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
    return transaction(async tx => {
      const [g] = await query(
        "SELECT * FROM class_group WITH(UPDLOCK,HOLDLOCK) WHERE class_id=@id AND status='OPEN' AND ends_at>SYSUTCDATETIME()",
        { id: classId },
        tx
      );
      if (!g) Validator.invalid('CLASS_CLOSED', 'Lớp chưa mở hoặc đã kết thúc.');
      let [e] = await query(
        `SELECT * FROM ${this.enrollmentTable} WITH(UPDLOCK,HOLDLOCK) WHERE student_id=@s AND class_id=@c`,
        { s: user.student_id, c: classId },
        tx
      );
      if (!e) {
        [e] = await query(
          `INSERT ${this.enrollmentTable}(student_id,class_id,status,fee_snapshot) OUTPUT INSERTED.* VALUES(@s,@c,@status,@amount)`,
          {
            s: user.student_id,
            c: classId,
            status: new Date(g.starts_at) <= new Date() ? 'CONTACT_REQUIRED' : 'PENDING_PAYMENT',
            amount: g.tuition_amount
          },
          tx
        );
      }
      return e;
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
        message: 'Đã thanh toán, chờ quản lý duyệt hoặc đã vào lớp.'
      };
    }
    if (new Date(e.starts_at) <= new Date()) {
      return {
        offline: true,
        message: 'Your enrollment is recorded and a salesperson will contact you shortly for payment.'
      };
    }
    const bank = process.env.PAYMENT_BANK_CODE;
    const account = process.env.PAYMENT_ACCOUNT_NUMBER;
    const payment: TuitionPaymentRecord = await transaction(async tx => {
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
    return {
      ...payment,
      qr_url: process.env.COMPANY_QR_URL || '/company-qr.svg',
      qr_placeholder: !process.env.COMPANY_QR_URL,
      automatic_confirmation: !!(process.env.SEPAY_WEBHOOK_API_KEY && account),
      account_name: process.env.PAYMENT_ACCOUNT_NAME,
      account_number: account,
      bank
    };
  }

  private async updateEnrollment(id: number, tx: any): Promise<void> {
    await query(
      `UPDATE ${this.enrollmentTable} SET status=CASE WHEN payment_status='PAID' AND approved=1 THEN 'SUCCESS' WHEN payment_status='PAID' THEN 'PENDING_APPROVAL' ELSE status END, success_at=CASE WHEN payment_status='PAID' AND approved=1 THEN COALESCE(success_at,SYSUTCDATETIME()) ELSE success_at END WHERE enrollment_id=@id`,
      { id },
      tx
    );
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
    await transaction(async tx => {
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
    const note = Validator.text(body.note, 300);
    if (!note) Validator.invalid('NOTE_REQUIRED', 'Cần ghi chú xác nhận khoản tiền thực nhận.');
    return transaction(async tx => {
      const [e] = await query(
        `SELECT e.*,g.starts_at FROM ${this.enrollmentTable} e WITH(UPDLOCK,HOLDLOCK) JOIN class_group g ON g.class_id=e.class_id WHERE enrollment_id=@id`,
        { id },
        tx
      );
      if (!e) Validator.invalid('ENROLLMENT_MISSING', 'Đăng ký không tồn tại.', 404);
      if (Validator.number(body.amount) !== Number(e.fee_snapshot)) Validator.invalid('AMOUNT_MISMATCH', 'Số tiền phải khớp học phí.');
      if (e.payment_status !== 'PAID') {
        const [pending] = await query(
          `SELECT TOP 1 payment_id FROM ${this.paymentTable} WITH(UPDLOCK,HOLDLOCK) WHERE enrollment_id=@id AND status='PENDING' ORDER BY payment_id DESC`,
          { id },
          tx
        );
        if (pending) {
          await query(
            `UPDATE ${this.paymentTable} SET status='SUCCEEDED',provider='MANUAL',confirmed_by=@actor,paid_at=SYSUTCDATETIME() WHERE payment_id=@id`,
            { id: pending.payment_id, actor: user.account_id },
            tx
          );
        } else {
          await query(
            `INSERT ${this.paymentTable}(enrollment_id,reference,amount,status,provider,confirmed_by,paid_at) VALUES(@id,@ref,@amount,'SUCCEEDED','OFFLINE',@actor,SYSUTCDATETIME())`,
            {
              id,
              ref: 'OFF' + SecurityUtil.token().slice(0, 16),
              amount: e.fee_snapshot,
              actor: user.account_id
            },
            tx
          );
        }
        await query(`UPDATE ${this.enrollmentTable} SET payment_status='PAID' WHERE enrollment_id=@id`, { id }, tx);
        await this.updateEnrollment(id, tx);
      }
      await this.accessService.audit(user, 'OFFLINE_PAYMENT', 'enrollment', id, note, tx);
      return { message: 'Manager đã xác nhận thực nhận học phí. Có thể duyệt ghi danh.' };
    });
  }

  public async approveEnrollment(user: SessionUser, id: number, approved: boolean): Promise<{ message: string }> {
    await transaction(async tx => {
      const [e] = await query(`SELECT * FROM ${this.enrollmentTable} WITH(UPDLOCK,HOLDLOCK) WHERE enrollment_id=@id`, { id }, tx);
      if (!e) Validator.invalid('ENROLLMENT_MISSING', 'Đăng ký không tồn tại.', 404);
      if (approved) {
        const [g] = await query('SELECT * FROM class_group WITH(UPDLOCK,HOLDLOCK) WHERE class_id=@id', { id: e.class_id }, tx);
        if (
          g?.format === 'INDIVIDUAL' &&
          (await query(
            `SELECT enrollment_id FROM ${this.enrollmentTable} WHERE class_id=@class AND student_id<>@student AND status='SUCCESS'`,
            { class: e.class_id, student: e.student_id },
            tx
          )).length
        ) {
          Validator.invalid('INDIVIDUAL_FULL', 'Lớp 1:1 đã có học sinh khác.', 409);
        }
      }
      if (approved && e.payment_status !== 'PAID') {
        Validator.invalid('PAYMENT_REQUIRED', 'Chưa thể duyệt vào lớp khi chưa nhận đủ học phí.');
      }
      await query(
        `UPDATE ${this.enrollmentTable} SET approved=@approved,approved_by=@actor,status=CASE WHEN @approved=0 THEN 'CANCELLED' ELSE status END WHERE enrollment_id=@id`,
        {
          id,
          approved: !!approved,
          actor: user.account_id
        },
        tx
      );
      if (approved) await this.updateEnrollment(id, tx);
      await this.accessService.audit(user, 'ENROLLMENT_APPROVAL', 'enrollment', id, String(approved), tx);
    });
    return { message: 'Đã cập nhật phê duyệt ghi danh.' };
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
