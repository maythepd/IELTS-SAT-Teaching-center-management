import { query, transaction } from '../database/db_connection.ts';
import { AccessService, accessService } from '../services/AccessService.ts';
import { Validator } from '../utils/errors.ts';
import { BusinessRules } from '../utils/rules.ts';
import type { SessionUser } from '../types/domain.ts';

export class LearningModel {
  private readonly materialTable: string;
  private readonly assignmentTable: string;
  private readonly submissionTable: string;
  private readonly scoreTable: string;
  private readonly accessService: AccessService;

  constructor(access: AccessService = accessService) {
    this.materialTable = 'course_material';
    this.assignmentTable = 'assignment';
    this.submissionTable = 'assignment_submission';
    this.scoreTable = 'assessment_score';
    this.accessService = access;
  }

  public async ownFile(user: SessionUser, id: unknown, tx: any = null): Promise<number | null> {
    if (!id) return null;
    const fileId = Validator.integer(id);
    if (
      !(await query('SELECT file_id FROM file_asset WHERE file_id=@id AND uploaded_by=@u', { id: fileId, u: user.account_id }, tx)).length
    ) {
      Validator.invalid('FILE_FORBIDDEN', 'File không thuộc người tải lên.', 403);
    }
    return fileId;
  }

  public httpUrl(value: unknown): string | null {
    const raw = Validator.text(value, 2000);
    if (!raw) return null;
    try {
      const u = new URL(raw);
      if (['http:', 'https:'].includes(u.protocol)) return u.toString();
    } catch {}
    Validator.invalid('URL_INVALID', 'Liên kết phải là HTTP hoặc HTTPS.');
  }

  public async materials(user: SessionUser, classId: number): Promise<any[]> {
    await this.accessService.classAccess(user, classId);
    return query(
      `SELECT m.*,f.original_name FROM ${this.materialTable} m LEFT JOIN file_asset f ON f.file_id=m.file_id WHERE class_id=@id ORDER BY material_id DESC`,
      { id: classId }
    );
  }

  public async saveMaterial(
    user: SessionUser,
    classId: number,
    body: Record<string, any>,
    id: number | null = null
  ): Promise<{ message: string }> {
    await this.accessService.teachingAccess(user, classId);
    const title = Validator.text(body.title, 200);
    if (!title) Validator.invalid('TITLE_REQUIRED', 'Vui lòng nhập tên tài liệu.');
    let file: number | null = null;
    if (body.file_id) {
      const [existing] = id
        ? await query(`SELECT file_id FROM ${this.materialTable} WHERE material_id=@id AND class_id=@c`, { id, c: classId })
        : [];
      file = existing?.file_id === Number(body.file_id) ? existing.file_id : await this.ownFile(user, body.file_id);
    }
    const url = this.httpUrl(body.external_url);
    if (!file && !url && !Validator.text(body.description, 10000)) {
      Validator.invalid('CONTENT_REQUIRED', 'Cần nội dung, file hoặc link tài liệu.');
    }
    const params = {
      id,
      c: classId,
      title,
      description: Validator.text(body.description, 10000),
      file,
      url,
      u: user.account_id
    };
    if (id) {
      const r = await query(
        `UPDATE ${this.materialTable} SET title=@title,description=@description,file_id=@file,external_url=@url OUTPUT INSERTED.material_id WHERE material_id=@id AND class_id=@c`,
        params
      );
      if (!r.length) Validator.invalid('MATERIAL_MISSING', 'Tài liệu không tồn tại.', 404);
    } else {
      await query(
        `INSERT ${this.materialTable}(class_id,title,description,file_id,external_url,created_by) VALUES(@c,@title,@description,@file,@url,@u)`,
        params
      );
    }
    return { message: 'Đã lưu tài liệu.' };
  }

  public async assignments(user: SessionUser, classId: number): Promise<any[]> {
    await this.accessService.classAccess(user, classId);
    return query(
      `SELECT a.*,(SELECT am.material_id FROM assignment_material am WHERE am.assignment_id=a.assignment_id FOR JSON PATH) materials_json,s.submission_id,s.status submission_status,s.score,s.feedback FROM ${this.assignmentTable} a LEFT JOIN ${this.submissionTable} s ON s.assignment_id=a.assignment_id AND s.student_id=@student WHERE a.class_id=@id AND (@role<>'STUDENT' OR a.status='PUBLISHED') ORDER BY a.due_at DESC`,
      {
        id: classId,
        student: user.student_id || null,
        role: user.role
      }
    );
  }

  public async assignmentDetail(user: SessionUser, id: number): Promise<Record<string, any>> {
    const [a] = await query(`SELECT * FROM ${this.assignmentTable} WHERE assignment_id=@id`, { id });
    if (!a) Validator.invalid('ASSIGNMENT_MISSING', 'Không tìm thấy bài tập.', 404);
    await this.accessService.classAccess(user, a.class_id);
    if (user.role === 'STUDENT' && a.status !== 'PUBLISHED') {
      Validator.invalid('ASSIGNMENT_HIDDEN', 'Bài tập chưa công bố.', 403);
    }
    return {
      ...a,
      materials: await query(
        `SELECT m.* FROM assignment_material am JOIN ${this.materialTable} m ON m.material_id=am.material_id WHERE am.assignment_id=@id`,
        { id }
      )
    };
  }

  public async saveAssignment(
    user: SessionUser,
    classId: number,
    body: Record<string, any>,
    id: number | null = null
  ): Promise<{ assignment_id: number }> {
    await this.accessService.teachingAccess(user, classId);
    const title = Validator.text(body.title, 200);
    const due = Validator.date(body.due_at);
    const max = Validator.number(body.max_score);
    const metric = Validator.text(body.metric_code, 30) || 'PERCENT';
    if (!title || !['IELTS_WRITING', 'IELTS_SPEAKING', 'GENERAL'].includes(body.task_type) || max === null || max <= 0) {
      Validator.invalid('ASSIGNMENT_INVALID', 'Kiểm tra tiêu đề, loại bài và thang điểm.');
    }
    if (due <= new Date()) Validator.invalid('DEADLINE_INVALID', 'Hạn nộp cần ở tương lai.');
    const format = Validator.text(body.submission_format, 10) || (body.task_type === 'IELTS_SPEAKING' ? 'AUDIO' : 'ANY');
    if (!['ANY', 'TEXT', 'LINK', 'FILE', 'AUDIO'].includes(format) || (body.task_type === 'IELTS_SPEAKING' && format !== 'AUDIO')) {
      Validator.invalid('SUBMISSION_FORMAT', 'Speaking cần bản ghi âm; chọn định dạng nộp bài hợp lệ.');
    }
    if (body.material_ids != null && !Array.isArray(body.material_ids)) {
      Validator.invalid('MATERIAL_INVALID', 'Danh sách tài liệu không hợp lệ.');
    }
    const materialIds: number[] | null =
      body.material_ids == null ? null : [...new Set((body.material_ids as unknown[]).map(x => Validator.integer(x)))];
    return transaction(async tx => {
      let assignmentId = id as number;
      const p = {
        id,
        c: classId,
        title,
        instructions: Validator.text(body.instructions, 30000),
        type: body.task_type,
        metric,
        max,
        criteria: Validator.text(body.criteria, 10000),
        due,
        u: user.account_id,
        status: body.status === 'DRAFT' ? 'DRAFT' : 'PUBLISHED'
      };
      if (id) {
        const [old] = await query(
          `SELECT task_type,submission_format FROM ${this.assignmentTable} WITH(UPDLOCK,HOLDLOCK) WHERE assignment_id=@id AND class_id=@c`,
          { id, c: classId },
          tx
        );
        if (
          old &&
          (old.submission_format !== format || old.task_type !== body.task_type) &&
          (await query(`SELECT TOP 1 submission_id FROM ${this.submissionTable} WHERE assignment_id=@id`, { id }, tx)).length
        ) {
          Validator.invalid('ASSIGNMENT_HAS_SUBMISSIONS', 'Bài đã có lượt nộp; không đổi loại bài hoặc định dạng nộp.', 409);
        }
        const result = await query(
          `UPDATE ${this.assignmentTable} SET title=@title,instructions=@instructions,task_type=@type,metric_code=@metric,max_score=@max,criteria=@criteria,due_at=@due,status=@status OUTPUT INSERTED.assignment_id WHERE assignment_id=@id AND class_id=@c`,
          p,
          tx
        );
        if (!result.length) Validator.invalid('ASSIGNMENT_MISSING', 'Bài tập không tồn tại.', 404);
      } else {
        const [a] = await query(
          `INSERT ${this.assignmentTable}(class_id,title,instructions,task_type,metric_code,max_score,criteria,due_at,created_by,status) OUTPUT INSERTED.assignment_id VALUES(@c,@title,@instructions,@type,@metric,@max,@criteria,@due,@u,@status)`,
          p,
          tx
        );
        assignmentId = a.assignment_id;
      }
      await query(`UPDATE ${this.assignmentTable} SET submission_format=@format WHERE assignment_id=@id`, { id: assignmentId, format }, tx);
      if (materialIds !== null) {
        await query('DELETE assignment_material WHERE assignment_id=@id', { id: assignmentId }, tx);
        for (const materialId of materialIds) {
          if (!(await query(`SELECT material_id FROM ${this.materialTable} WHERE material_id=@id AND class_id=@class`, { id: materialId, class: classId }, tx)).length) {
            Validator.invalid('MATERIAL_INVALID', 'Tài liệu phải thuộc cùng lớp.');
          }
          await query('INSERT assignment_material(assignment_id,material_id) VALUES(@assignment,@material)', { assignment: assignmentId, material: materialId }, tx);
        }
      }
      await query(
        `IF EXISTS(SELECT 1 FROM schedule_event WHERE assignment_id=@id)
   UPDATE schedule_event SET title=@title,starts_at=@due,ends_at=DATEADD(minute,1,@due),reminder_at=DATEADD(hour,-24,@due),reminder_queued=0 WHERE assignment_id=@id
   ELSE INSERT schedule_event(owner_id,class_id,assignment_id,title,event_type,starts_at,ends_at,reminder_at) VALUES(@u,@c,@id,@title,'ASSIGNMENT_DEADLINE',@due,DATEADD(minute,1,@due),DATEADD(hour,-24,@due))`,
        { ...p, id: assignmentId },
        tx
      );
      return { assignment_id: assignmentId };
    });
  }

  private validateSubmissionFormat(format: string, payload: { file: number | null; content: string; url: string | null }): void {
    const { file, content, url } = payload;
    if (
      (format === 'TEXT' && (!content || file || url)) ||
      (format === 'LINK' && (!url || file || content)) ||
      (['FILE', 'AUDIO'].includes(format) && (!file || url))
    ) {
      Validator.invalid('SUBMISSION_FORMAT', 'Nội dung không đúng định dạng nộp bài giáo viên yêu cầu.');
    }
  }

  public async submit(user: SessionUser, id: number, body: Record<string, any>): Promise<{ submission_id: number }> {
    const a = await this.assignmentDetail(user, id);
    if (!user.student_id) Validator.invalid('STUDENT_ONLY', 'Chỉ Student được nộp bài.', 403);
    const file = await this.ownFile(user, body.file_id);
    const content = Validator.text(body.text_content, 60000);
    const url = this.httpUrl(body.external_url);
    if (!file && !content && !url) Validator.invalid('CONTENT_REQUIRED', 'Chưa có nội dung bài nộp.');
    this.validateSubmissionFormat(a.submission_format, { file, content, url });
    if (a.task_type === 'IELTS_SPEAKING' || a.submission_format === 'AUDIO') {
      if (!file) Validator.invalid('RECORDING_REQUIRED', 'Bài Speaking cần file ghi âm.');
      const [asset] = await query('SELECT mime_type FROM file_asset WHERE file_id=@id', { id: file });
      if (!asset?.mime_type.startsWith('audio/') && asset?.mime_type !== 'video/webm') {
        Validator.invalid('RECORDING_REQUIRED', 'Speaking cần định dạng âm thanh hoặc WebM.');
      }
    }
    return transaction(async tx => {
      const [locked] = await query(`SELECT * FROM ${this.assignmentTable} WITH(UPDLOCK,HOLDLOCK) WHERE assignment_id=@id`, { id }, tx);
      await this.accessService.classAccess(user, a.class_id, tx);
      if (!locked || new Date(locked.due_at) <= new Date() || locked.status !== 'PUBLISHED') {
        Validator.invalid('DEADLINE_PASSED', 'Đã hết hạn hoặc bài tập không còn mở.');
      }
      if (locked.submission_format !== a.submission_format || locked.task_type !== a.task_type) {
        Validator.invalid('ASSIGNMENT_CHANGED', 'Yêu cầu nộp bài vừa thay đổi. Tải lại bài tập.', 409);
      }
      if ((await query(`SELECT submission_id FROM ${this.submissionTable} WHERE assignment_id=@id AND student_id=@s`, { id, s: user.student_id }, tx)).length) {
        Validator.invalid('ALREADY_SUBMITTED', 'Bài đã được nộp.', 409);
      }
      const [r] = await query(
        `INSERT ${this.submissionTable}(assignment_id,student_id,text_content,external_url,file_id) OUTPUT INSERTED.submission_id VALUES(@id,@s,@content,@url,@file)`,
        { id, s: user.student_id, content, url, file },
        tx
      );
      return r;
    });
  }

  public async listStudentSubmissions(studentId: number): Promise<any[]> {
    return query(
      `SELECT s.*,a.title,a.metric_code,a.max_score FROM ${this.submissionTable} s JOIN ${this.assignmentTable} a ON a.assignment_id=s.assignment_id WHERE student_id=@id ORDER BY submitted_at DESC`,
      { id: studentId }
    );
  }

  public async submissions(user: SessionUser, id: number): Promise<any[]> {
    const a = await this.assignmentDetail(user, id);
    await this.accessService.teachingAccess(user, a.class_id);
    return query(
      `SELECT s.*,a.full_name FROM ${this.submissionTable} s JOIN student st ON st.student_id=s.student_id JOIN account a ON a.account_id=st.account_id WHERE assignment_id=@id ORDER BY submitted_at`,
      { id }
    );
  }

  public async submission(user: SessionUser, id: number): Promise<Record<string, any>> {
    const [s] = await query(
      `SELECT s.*,a.title,a.class_id,a.metric_code,a.max_score,a.criteria FROM ${this.submissionTable} s JOIN ${this.assignmentTable} a ON a.assignment_id=s.assignment_id WHERE submission_id=@id`,
      { id }
    );
    if (!s) Validator.invalid('SUBMISSION_MISSING', 'Không có bài nộp.', 404);
    if (user.role === 'STUDENT') {
      if (s.student_id !== user.student_id) Validator.invalid('FORBIDDEN', 'Không được xem bài này.', 403);
    } else {
      await this.accessService.teachingAccess(user, s.class_id);
    }
    return s;
  }

  public async grade(user: SessionUser, id: number, body: Record<string, any>): Promise<{ message: string }> {
    const s = await this.submission(user, id);
    await this.accessService.teachingAccess(user, s.class_id);
    const score = Validator.number(body.score);
    if (!BusinessRules.scoreValid(s.metric_code, score, Number(s.max_score))) {
      Validator.invalid('SCORE_INVALID', 'Điểm ngoài thang hoặc sai bước điểm của metric.');
    }
    await transaction(async tx => {
      await query(
        `UPDATE ${this.submissionTable} SET score=@score,feedback=@feedback,graded_by=@u,graded_at=SYSUTCDATETIME(),status='GRADED' WHERE submission_id=@id`,
        {
          id,
          score,
          feedback: Validator.text(body.feedback, 20000),
          u: user.account_id
        },
        tx
      );
      await query(
        `IF EXISTS(SELECT 1 FROM ${this.scoreTable} WHERE submission_id=@id)
  UPDATE ${this.scoreTable} SET score_value=@score,max_value=@max,assessment_date=SYSUTCDATETIME(),created_by=@u WHERE submission_id=@id
  ELSE INSERT ${this.scoreTable}(student_id,class_id,metric_code,score_value,max_value,assessment_date,label,submission_id,created_by) VALUES(@student,@class,@metric,@score,@max,SYSUTCDATETIME(),@label,@id,@u)`,
        {
          id,
          score,
          max: s.max_score,
          u: user.account_id,
          student: s.student_id,
          class: s.class_id,
          metric: s.metric_code,
          label: s.title
        },
        tx
      );
    });
    return { message: 'Đã lưu điểm và feedback.' };
  }

  public async progress(
    user: SessionUser,
    studentId: number,
    filters: { metric?: unknown; from?: unknown; to?: unknown } = {}
  ): Promise<Record<string, any>> {
    await this.accessService.studentAccess(user, studentId);
    const metric = Validator.text(filters.metric, 30);
    const from = filters.from ? Validator.date(filters.from) : new Date('2000-01-01');
    const to = filters.to ? Validator.date(filters.to) : new Date('2100-01-01');
    if (to <= from) Validator.invalid('PERIOD_INVALID', 'Ngày kết thúc phải sau ngày bắt đầu.');
    const scores = await query(
      `SELECT a.* FROM ${this.scoreTable} a WHERE student_id=@id AND (@metric='' OR metric_code=@metric) AND assessment_date>=@from AND assessment_date<@to AND (@teacher IS NULL OR EXISTS(SELECT 1 FROM class_teacher ct WHERE ct.class_id=a.class_id AND ct.teacher_id=@teacher)) ORDER BY assessment_date`,
      {
        id: studentId,
        metric,
        from,
        to,
        teacher: user.role === 'TEACHER' ? user.teacher_id : null
      }
    );
    return {
      scores,
      targets: await query('SELECT * FROM student_target WHERE student_id=@id', { id: studentId }),
      insufficient_data: scores.length < 2
    };
  }

  public async assessmentDetail(user: SessionUser, studentId: number, id: number): Promise<Record<string, any>> {
    await this.accessService.studentAccess(user, studentId);
    const [assessment] = await query(
      `SELECT * FROM ${this.scoreTable} WHERE score_id=@id AND student_id=@student`,
      { id, student: studentId }
    );
    if (!assessment) Validator.invalid('ASSESSMENT_MISSING', 'Không tìm thấy kết quả đánh giá.', 404);
    if (user.role === 'TEACHER') await this.accessService.teachingAccess(user, assessment.class_id);
    return {
      assessment,
      submission: assessment.submission_id ? await this.submission(user, assessment.submission_id) : null,
      answers: assessment.attempt_id
        ? await query(
            "SELECT q.prompt,q.question_type,q.section_code,q.points,a.answer_text,a.file_id,a.points_awarded,a.feedback FROM test_answer a JOIN test_question q ON q.question_id=a.question_id WHERE a.attempt_id=@attempt AND q.section_code=REPLACE(@metric,'_PERCENT','') ORDER BY q.position",
            { attempt: assessment.attempt_id, metric: assessment.metric_code }
          )
        : []
    };
  }

  public async setTarget(user: SessionUser, id: number, body: Record<string, any>): Promise<{ message: string }> {
    await this.accessService.studentAccess(user, id);
    if (user.role === 'STUDENT') Validator.invalid('FORBIDDEN', 'Giáo viên phụ trách đặt mục tiêu.', 403);
    const metric = Validator.text(body.metric_code, 30);
    const value = Validator.number(body.target_value);
    const max =
      metric.endsWith('_PERCENT') || metric === 'PERCENT'
        ? 100
        : metric.startsWith('IELTS_')
        ? 9
        : metric === 'SAT_TOTAL'
        ? 1600
        : ['SAT_MATH', 'SAT_RW'].includes(metric)
        ? 800
        : 100;
    if (!metric || !BusinessRules.scoreValid(metric, value, max)) {
      Validator.invalid('TARGET_INVALID', 'Mục tiêu sai metric hoặc thang điểm.');
    }
    await query(
      'IF EXISTS(SELECT 1 FROM student_target WHERE student_id=@id AND metric_code=@metric) UPDATE student_target SET target_value=@value WHERE student_id=@id AND metric_code=@metric ELSE INSERT student_target(student_id,metric_code,target_value) VALUES(@id,@metric,@value)',
      { id, metric, value }
    );
    return { message: 'Đã lưu mục tiêu.' };
  }
}

export const learningModel = new LearningModel(accessService);
