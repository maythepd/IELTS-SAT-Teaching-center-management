import { query } from '../database/db_connection.ts';
import { Validator } from '../utils/errors.ts';
import type { SessionUser } from '../types/domain.ts';

export class AccessService {
  private readonly auditTable: string;

  constructor() {
    this.auditTable = 'audit_log';
  }

  public async classAccess(user: SessionUser, classId: number, tx: any = null): Promise<void> {
    if (user.role === 'MANAGER') return;
    const rows =
      user.role === 'TEACHER'
        ? await query(
            'SELECT 1 AS ok FROM class_teacher WHERE class_id=@id AND teacher_id=@teacher',
            { id: classId, teacher: user.teacher_id },
            tx
          )
        : await query(
            "SELECT 1 AS ok FROM enrollment WHERE class_id=@id AND student_id=@student AND status='SUCCESS'",
            { id: classId, student: user.student_id },
            tx
          );
    if (!rows.length) Validator.invalid('CLASS_FORBIDDEN', 'Bạn không có quyền truy cập lớp này.', 403);
  }

  public async teachingAccess(user: SessionUser, classId: number, tx: any = null): Promise<void> {
    if (!['TEACHER', 'MANAGER'].includes(user.role)) {
      Validator.invalid('FORBIDDEN', 'Chỉ giáo viên phụ trách hoặc quản lý được thao tác.', 403);
    }
    await this.classAccess(user, classId, tx);
  }

  public async studentAccess(user: SessionUser, studentId: number): Promise<void> {
    if (user.role === 'MANAGER' || (user.role === 'STUDENT' && user.student_id === studentId)) return;
    if (
      user.role === 'TEACHER' &&
      (
        await query(
          "SELECT TOP 1 1 ok FROM enrollment e JOIN class_teacher ct ON ct.class_id=e.class_id WHERE e.student_id=@id AND e.status='SUCCESS' AND ct.teacher_id=@teacher",
          { id: studentId, teacher: user.teacher_id }
        )
      ).length
    ) {
      return;
    }
    Validator.invalid('STUDENT_FORBIDDEN', 'Không được xem học sinh này.', 403);
  }

  public async audit(
    user: Partial<SessionUser> | null,
    action: string,
    type: string,
    id: number,
    summary: string = '',
    tx: any = null
  ): Promise<void> {
    await query(
      `INSERT ${this.auditTable}(actor_id,action,entity_type,entity_id,summary) VALUES(@actor,@action,@type,@id,@summary)`,
      {
        actor: user?.account_id || null,
        action,
        type,
        id,
        summary
      },
      tx
    );
  }
}

export const accessService = new AccessService();
