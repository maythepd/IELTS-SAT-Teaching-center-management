import { query, transaction } from '../database/db_connection.ts';
import { Validator } from '../utils/errors.ts';
import { SecurityUtil } from '../utils/security.ts';
import { BusinessRules } from '../utils/rules.ts';
import { AccessService, accessService } from '../services/AccessService.ts';
import type { EnrollmentRecord, TuitionPaymentRecord, SessionUser } from '../types/domain.ts';

export class EnrollmentPaymentModel {
  private readonly enrollmentTable: string;
  private readonly paymentTable: string;
  private readonly eventTable: string;
  private readonly accessService: AccessService;

  constructor(access: AccessService = accessService) {
    this.enrollmentTable = 'enrollment';
    this.paymentTable = 'tuition_payment';
    this.eventTable = 'payment_event';
    this.accessService = access;
  }

  public async enroll(user: SessionUser, classId: number): Promise<EnrollmentRecord> {
    if (!user.student_id) Validator.invalid('STUDENT_ONLY', 'Chỉ Student được đăng ký.', 403);
    return transaction(tx => this.findOrCreateEnrollment(user.student_id as number, classId, tx));
  }

  private async findOrCreateEnrollment(studentId: number, classId: number, tx: any): Promise<EnrollmentRecord> {
    const [g] = await query(
      "SELECT * FROM class_group WITH(UPDLOCK,HOLDLOCK) WHERE class_id=@id AND status='OPEN' AND ends_at>SYSUTCDATETIME()",
      { id: classId }, tx
    );
    if (!g) Validator.invalid('CLASS_CLOSED', 'Lớp chưa mở hoặc đã kết thúc.');
    let [e] = await query(
      `SELECT * FROM ${this.enrollmentTable} WITH(UPDLOCK,HOLDLOCK) WHERE student_id=@s AND class_id=@c`,
      { s: studentId, c: classId }, tx
    );
    if (!e) {
      [e] = await query(
        `INSERT ${this.enrollmentTable}(student_id,class_id,status,fee_snapshot) OUTPUT INSERTED.* VALUES(@s,@c,@status,@amount)`,
        {
          s: studentId, c: classId,
          status: new Date(g.starts_at) <= new Date() ? 'CONTACT_REQUIRED' : 'PENDING_PAYMENT',
          amount: g.tuition_amount
        }, tx
      );
    }
    return e;
  }

  public async enrollOffline(user: SessionUser, body: Record<string, any>): Promise<Record<string, any>> {
    if (user.role !== 'MANAGER') Validator.invalid('FORBIDDEN', 'Chỉ Manager được ghi danh thủ công.', 403);
    const studentId = Validator.integer(body.student_id);
    const classId = Validator.integer(body.class_id);
    return transaction(async tx => {
      // All payment/admission paths acquire the class lock before enrollment rows.
      await query('SELECT class_id FROM class_group WITH(UPDLOCK,HOLDLOCK) WHERE class_id=@id', { id: classId }, tx);
      const [student] = await query(
        "SELECT s.student_id FROM student s JOIN account a ON a.account_id=s.account_id WHERE s.student_id=@id AND a.role='STUDENT' AND a.status='ACTIVE'",
        { id: studentId }, tx
      );
      if (!student) Validator.invalid('STUDENT_INVALID', 'Cần chọn Student đã có tài khoản đang hoạt động.');
      const e = await this.findOrCreateEnrollment(studentId, classId, tx);
      if (e.status === 'CANCELLED') Validator.invalid('ENROLLMENT_CANCELLED', 'Đăng ký đã hủy; không tự mở lại.');
      const result = await this.confirmOffline(user, e.enrollment_id, body, tx);
      await this.accessService.audit(user, 'MANUAL_ENROLLMENT', 'enrollment', e.enrollment_id,
        'Tạo hoặc sử dụng lại đăng ký và xác nhận học phí ngoài hệ thống.', tx);
      return { ...result, enrollment_id: e.enrollment_id };
    });
  }

  public async listStudentEnrollments(studentId: number): Promise<any[]> {
    return query(
      `SELECT e.*,g.code,c.name FROM ${this.enrollmentTable} e JOIN class_group g ON g.class_id=e.class_id JOIN course c ON c.course_id=g.course_id WHERE student_id=@id ORDER BY enrollment_id DESC`,
      { id: studentId }
    );
  }

  public async listAllEnrollments(): Promise<any[]> {
    return query(
      `SELECT e.*,g.code,g.starts_at,a.full_name,a.email FROM ${this.enrollmentTable} e JOIN class_group g ON g.class_id=e.class_id JOIN student s ON s.student_id=e.student_id JOIN account a ON a.account_id=s.account_id ORDER BY requested_at DESC`
    );
  }

  public async enrollmentDetail(user: SessionUser, id: number): Promise<Record<string, any>> {
    const [e] = await query(
      `SELECT e.*,g.starts_at,g.ends_at,g.code,c.name FROM ${this.enrollmentTable} e JOIN class_group g ON g.class_id=e.class_id JOIN course c ON c.course_id=g.course_id WHERE enrollment_id=@id`,
      { id }
    );
    if (!e) Validator.invalid('ENROLLMENT_MISSING', 'Không tìm thấy đăng ký.', 404);
    if (user.role !== 'MANAGER' && e.student_id !== user.student_id) {
      Validator.invalid('FORBIDDEN', 'Không được xem đăng ký này.', 403);
    }
    return {
      ...e,
      payments: await query(`SELECT * FROM ${this.paymentTable} WHERE enrollment_id=@id ORDER BY payment_id DESC`, { id })
    };
  }

  public async requestPayment(user: SessionUser, id: number): Promise<Record<string, any>> {
    const e = await this.enrollmentDetail(user, id);
    if (e.payment_status === 'PAID') {
      return {
        already_paid: true,
        message: e.status === 'SUCCESS' ? 'Đã thanh toán và có quyền vào lớp.' : 'Đã nhận tiền; quản lý đang xử lý điều kiện ghi danh.'
      };
    }
    if (new Date(e.starts_at) <= new Date()) {
      return {
        offline: true,
        message: 'Your enrollment is recorded and a salesperson will contact you shortly for payment.'
      };
    }
    const bank = process.env.PAYMENT_BANK_CODE?.trim();
    const account = process.env.PAYMENT_ACCOUNT_NUMBER?.trim();
    if (!bank || !account) Validator.invalid('PAYMENT_NOT_CONFIGURED', 'Chưa cấu hình ngân hàng và tài khoản nhận học phí.', 503);
    if (e.status === 'CANCELLED') Validator.invalid('ENROLLMENT_CANCELLED', 'Đăng ký đã hủy; liên hệ quản lý.');
    const payment: TuitionPaymentRecord = await transaction(async tx => {
      const [g] = await query('SELECT * FROM class_group WITH(UPDLOCK,HOLDLOCK) WHERE class_id=@id', { id: e.class_id }, tx);
      if (!g || g.status !== 'OPEN' || new Date(g.ends_at) <= new Date() || new Date(g.starts_at) <= new Date()) {
        Validator.invalid('CLASS_UNAVAILABLE', 'Lớp không còn nhận thanh toán QR; liên hệ quản lý.');
      }
      const [current] = await query('SELECT * FROM enrollment WITH(UPDLOCK,HOLDLOCK) WHERE enrollment_id=@id', { id }, tx);
      if (!current || current.status === 'CANCELLED' || current.payment_status === 'PAID') {
        Validator.invalid('PAYMENT_STATE_CHANGED', 'Trạng thái đăng ký đã thay đổi. Tải lại trang.', 409);
      }
      if (g.format === 'INDIVIDUAL' && (await query("SELECT enrollment_id FROM enrollment WHERE class_id=@class AND student_id<>@student AND status='SUCCESS'", { class: g.class_id, student: e.student_id }, tx)).length) {
        Validator.invalid('INDIVIDUAL_FULL', 'Lớp 1:1 đã có học sinh; chọn lớp khác.', 409);
      }
      const [existing] = await query(
        `SELECT TOP 1 * FROM ${this.paymentTable} WITH(UPDLOCK,HOLDLOCK) WHERE enrollment_id=@id AND status='PENDING' ORDER BY payment_id DESC`,
        { id },
        tx
      );
      if (existing) return existing;
      const reference = 'PAY' + SecurityUtil.token().slice(0, 12).toUpperCase();
      const [p] = await query(
        `INSERT ${this.paymentTable}(enrollment_id,reference,amount,provider) OUTPUT INSERTED.* VALUES(@id,@ref,@amount,'BANK_TRANSFER')`,
        {
          id,
          ref: reference,
          amount: e.fee_snapshot
        },
        tx
      );
      return p;
    });
    const qr = new URL('https://vietqr.app/img');
    qr.search = new URLSearchParams({ acc: account, bank, amount: String(payment.amount), des: payment.reference }).toString();
    return {
      ...payment,
      qr_url: qr.toString(),
      automatic_confirmation: !!(process.env.SEPAY_WEBHOOK_API_KEY && account),
      account_name: process.env.PAYMENT_ACCOUNT_NAME,
      account_number: account,
      bank
    };
  }

  // Call while holding the class update lock. confirmed admission is distinct from receipt of money.
  // approved is retained for schema compatibility: it means admission completed, not human approval.
  private async updateEnrollment(id: number, tx: any, managerId: number | null = null): Promise<string> {
    const [e] = await query('SELECT * FROM enrollment WITH(UPDLOCK,HOLDLOCK) WHERE enrollment_id=@id', { id }, tx);
    if (!e) Validator.invalid('ENROLLMENT_MISSING', 'Không tìm thấy đăng ký.', 404);
    if (e.payment_status !== 'PAID' || e.status === 'SUCCESS' || e.status === 'CANCELLED') return e.status;
    const [g] = await query('SELECT * FROM class_group WITH(UPDLOCK,HOLDLOCK) WHERE class_id=@id', { id: e.class_id }, tx);
    let reason = !g || g.status !== 'OPEN' || new Date(g.ends_at) <= new Date() ? 'Lớp đã đóng hoặc kết thúc.' : '';
    if (!reason && g.format === 'INDIVIDUAL' && (await query(
      "SELECT enrollment_id FROM enrollment WHERE class_id=@class AND student_id<>@student AND status='SUCCESS'",
      { class: e.class_id, student: e.student_id }, tx
    )).length) reason = 'Lớp 1:1 đã có học sinh khác.';
    const status = BusinessRules.enrollmentState(e.payment_status, !reason);
    await query(`UPDATE enrollment SET status=@status,approved=@admitted,approved_by=@actor,
      success_at=CASE WHEN @admitted=1 THEN COALESCE(success_at,SYSUTCDATETIME()) ELSE success_at END
      WHERE enrollment_id=@id`, { id, status, admitted: !reason, actor: reason ? null : managerId }, tx);
    await this.accessService.audit(managerId ? { account_id: managerId } : null, reason ? 'ENROLLMENT_REVIEW' : managerId ? 'MANUAL_ADMISSION' : 'AUTO_ENROLLMENT', 'enrollment', id,
      reason || 'Đã xác nhận đủ học phí và kiểm tra điều kiện lớp.', tx);
    return status;
  }

  public async webhook(authorization: string | undefined, body: Record<string, any>): Promise<{ success: boolean }> {
    if (!process.env.SEPAY_WEBHOOK_API_KEY || !SecurityUtil.safeEqual(authorization || '', `Apikey ${process.env.SEPAY_WEBHOOK_API_KEY}`)) {
      Validator.invalid('WEBHOOK_AUTH', 'Webhook không hợp lệ.', 401);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body) || !body.id || !['in', 'out'].includes(body.transferType)) {
      Validator.invalid('WEBHOOK_INVALID', 'Dữ liệu webhook không hợp lệ.', 400);
    }
    if (!process.env.PAYMENT_ACCOUNT_NUMBER) {
      Validator.invalid('PAYMENT_NOT_CONFIGURED', 'Chưa cấu hình tài khoản nhận tiền.', 503);
    }
    if (!body.id || body.transferType !== 'in') return { success: true };
    const external = String(body.id);
    const ref = String(body.content || '').toUpperCase().match(/\bPAY[A-F0-9]{12}\b/)?.[0];
    const [target] = ref ? await query('SELECT e.class_id FROM tuition_payment p JOIN enrollment e ON e.enrollment_id=p.enrollment_id WHERE p.reference=@ref', { ref }) : [];
    await transaction(async tx => {
      if (target) await query('SELECT class_id FROM class_group WITH(UPDLOCK,HOLDLOCK) WHERE class_id=@id', { id: target.class_id }, tx);
      if ((await query(`SELECT event_id FROM ${this.eventTable} WITH(UPDLOCK,HOLDLOCK) WHERE external_id=@external`, { external }, tx)).length) {
        return;
      }
      const [p] = ref
        ? await query(
            `SELECT p.*,e.payment_status enrollment_payment_status FROM ${this.paymentTable} p WITH(UPDLOCK,HOLDLOCK) JOIN ${this.enrollmentTable} e WITH(UPDLOCK,HOLDLOCK) ON e.enrollment_id=p.enrollment_id WHERE p.reference=@ref`,
            { ref },
            tx
          )
        : [];
      const matched =
        p &&
        p.status !== 'SUCCEEDED' &&
        p.enrollment_payment_status !== 'PAID' &&
        BusinessRules.paymentMatch(body, p.reference, p.amount, process.env.PAYMENT_ACCOUNT_NUMBER as string);
      await query(
        `INSERT ${this.eventTable}(external_id,payment_id,status,reason) VALUES(@external,@id,@status,@reason)`,
        {
          external,
          id: p?.payment_id || null,
          status: matched ? 'PROCESSED' : 'NEEDS_REVIEW',
          reason: matched
            ? null
            : p?.enrollment_payment_status === 'PAID'
            ? 'Đăng ký đã có thanh toán: kiểm tra khoản nhận thêm.'
            : 'Không khớp reference, số tiền hoặc tài khoản nhận'
        },
        tx
      );
      if (!matched) return;
      if (p.status !== 'SUCCEEDED') {
        await query(
          `UPDATE ${this.paymentTable} SET status='SUCCEEDED',provider_transaction_id=@external,paid_at=SYSUTCDATETIME() WHERE payment_id=@id`,
          { id: p.payment_id, external },
          tx
        );
        await query(`UPDATE ${this.enrollmentTable} SET payment_status='PAID' WHERE enrollment_id=@id`, { id: p.enrollment_id }, tx);
        await this.updateEnrollment(p.enrollment_id, tx);
      }
    });
    return { success: true };
  }

  public async offline(user: SessionUser, id: number, body: Record<string, any>): Promise<{ message: string }> {
    if (user.role !== 'MANAGER') Validator.invalid('FORBIDDEN', 'Chỉ Manager được xác nhận học phí.', 403);
    const detail = await this.enrollmentDetail(user, id);
    return transaction(async tx => {
      await query('SELECT class_id FROM class_group WITH(UPDLOCK,HOLDLOCK) WHERE class_id=@id', { id: detail.class_id }, tx);
      return this.confirmOffline(user, id, body, tx);
    });
  }

  private async confirmOffline(user: SessionUser, id: number, body: Record<string, any>, tx: any): Promise<{ message: string }> {
    const note = Validator.text(body.note, 300);
    if (!note) Validator.invalid('NOTE_REQUIRED', 'Cần ghi chú xác nhận khoản tiền thực nhận.');
    const [e] = await query(`SELECT * FROM ${this.enrollmentTable} WITH(UPDLOCK,HOLDLOCK) WHERE enrollment_id=@id`, { id }, tx);
    if (!e) Validator.invalid('ENROLLMENT_MISSING', 'Đăng ký không tồn tại.', 404);
    if (Validator.number(body.amount) !== Number(e.fee_snapshot)) Validator.invalid('AMOUNT_MISMATCH', 'Số tiền phải khớp học phí đã chốt.');
    if (e.payment_status !== 'PAID') {
      const [pending] = await query(
        `SELECT TOP 1 payment_id FROM ${this.paymentTable} WITH(UPDLOCK,HOLDLOCK) WHERE enrollment_id=@id AND status='PENDING' ORDER BY payment_id DESC`,
        { id }, tx
      );
      if (pending) {
        await query(
          `UPDATE ${this.paymentTable} SET status='SUCCEEDED',provider='MANUAL',confirmed_by=@actor,paid_at=SYSUTCDATETIME() WHERE payment_id=@id`,
          { id: pending.payment_id, actor: user.account_id }, tx
        );
      } else {
        await query(
          `INSERT ${this.paymentTable}(enrollment_id,reference,amount,status,provider,confirmed_by,paid_at) VALUES(@id,@ref,@amount,'SUCCEEDED','OFFLINE',@actor,SYSUTCDATETIME())`,
          { id, ref: 'OFF' + SecurityUtil.token().slice(0, 16), amount: e.fee_snapshot, actor: user.account_id }, tx
        );
      }
      await query(`UPDATE ${this.enrollmentTable} SET payment_status='PAID' WHERE enrollment_id=@id`, { id }, tx);
      await this.accessService.audit(user, 'OFFLINE_PAYMENT', 'enrollment', id, note, tx);
    }
    const status = await this.updateEnrollment(id, tx, user.account_id);
    return {
      message: status === 'SUCCESS'
        ? 'Đã xác nhận học phí và ghi danh vào lớp trong một thao tác.'
        : 'Đã ghi nhận học phí; điều kiện lớp chưa cho phép ghi danh. Cần xử lý thủ công.'
    };
  }

  // Existing endpoint retained only for retrying paid exceptions or recording cancellation.
  public async approveEnrollment(user: SessionUser, id: number, approved: boolean): Promise<{ message: string }> {
    if (user.role !== 'MANAGER') Validator.invalid('FORBIDDEN', 'Chỉ Manager được xử lý ghi danh.', 403);
    const detail = await this.enrollmentDetail(user, id);
    await transaction(async tx => {
      await query('SELECT class_id FROM class_group WITH(UPDLOCK,HOLDLOCK) WHERE class_id=@id', { id: detail.class_id }, tx);
      const [e] = await query('SELECT * FROM enrollment WITH(UPDLOCK,HOLDLOCK) WHERE enrollment_id=@id', { id }, tx);
      if (!e) Validator.invalid('ENROLLMENT_MISSING', 'Đăng ký không tồn tại.', 404);
      if (approved) {
        if (e.payment_status !== 'PAID') Validator.invalid('PAYMENT_REQUIRED', 'Chưa xác nhận đủ học phí.');
        if (e.status === 'CANCELLED') Validator.invalid('ENROLLMENT_CANCELLED', 'Không tự mở lại đăng ký đã hủy.');
        const status = await this.updateEnrollment(id, tx, user.account_id);
        if (status !== 'SUCCESS') Validator.invalid('ENROLLMENT_REVIEW', 'Điều kiện lớp chưa cho phép hoàn tất ghi danh.', 409);
      } else {
        await query("UPDATE enrollment SET approved=0,approved_by=@actor,status='CANCELLED' WHERE enrollment_id=@id", { id, actor: user.account_id }, tx);
      }
      await this.accessService.audit(user, approved ? 'ENROLLMENT_RETRY' : 'ENROLLMENT_CANCEL', 'enrollment', id, '', tx);
    });
    return { message: approved ? 'Đã kiểm tra và hoàn tất ghi danh.' : 'Đã hủy đăng ký; khoản tiền đã nhận vẫn được giữ để đối soát.' };
  }

  public async listAllPayments(): Promise<any[]> {
    return query(
      `SELECT p.*,a.full_name,g.code FROM ${this.paymentTable} p JOIN ${this.enrollmentTable} e ON e.enrollment_id=p.enrollment_id JOIN student s ON s.student_id=e.student_id JOIN account a ON a.account_id=s.account_id JOIN class_group g ON g.class_id=e.class_id ORDER BY payment_id DESC`
    );
  }

  public async listPaymentEvents(): Promise<any[]> {
    return query(`SELECT TOP 200 * FROM ${this.eventTable} ORDER BY event_id DESC`);
  }
}

export const enrollmentPaymentModel = new EnrollmentPaymentModel(accessService);
