import { query, transaction } from '../database/db_connection.ts';
import { Validator } from '../utils/errors.ts';
import { AccessService, accessService } from '../services/AccessService.ts';
import { BusinessRules } from '../utils/rules.ts';
import type { SessionUser } from '../types/domain.ts';

export class PayrollModel {
  private readonly rateTable: string;
  private readonly bonusTable: string;
  private readonly accessService: AccessService;

  constructor(access: AccessService = accessService) {
    this.rateTable = 'teacher_rate';
    this.bonusTable = 'teacher_bonus';
    this.accessService = access;
  }

  public async payroll(user: SessionUser, period: string): Promise<Record<string, any>> {
    if (!/^\d{4}-\d{2}$/.test(period) || Number(period.slice(5)) < 1 || Number(period.slice(5)) > 12) {
      Validator.invalid('PERIOD_INVALID', 'Chọn tháng theo YYYY-MM.');
    }
    const { start, end } = BusinessRules.periodBounds(period);
    const sessions = await query(
      `SELECT s.*,e.starts_at,e.title,g.code,g.format,ac.full_name,COALESCE(s.hourly_rate,r.hourly_rate) effective_rate,
 CASE WHEN COALESCE(s.hourly_rate,r.hourly_rate) IS NULL THEN NULL ELSE ROUND(CAST(s.duration_minutes AS DECIMAL(18,4))/60*COALESCE(s.hourly_rate,r.hourly_rate),2) END amount
 FROM teaching_session s JOIN schedule_event e ON e.event_id=s.event_id JOIN class_group g ON g.class_id=s.class_id JOIN teacher t ON t.teacher_id=s.teacher_id JOIN account ac ON ac.account_id=t.account_id
 OUTER APPLY(SELECT TOP 1 hourly_rate FROM ${this.rateTable} tr WHERE tr.teacher_id=s.teacher_id AND tr.class_format=g.format AND tr.valid_from<=CAST(DATEADD(hour,7,e.starts_at) AS DATE) AND (tr.valid_to IS NULL OR tr.valid_to>=CAST(DATEADD(hour,7,e.starts_at) AS DATE)) ORDER BY tr.valid_from DESC) r
 WHERE s.recorded_at IS NOT NULL AND e.starts_at>=@start AND e.starts_at<@end AND (@teacher IS NULL OR s.teacher_id=@teacher) ORDER BY ac.full_name,e.starts_at`,
      {
        start,
        end,
        teacher: user.role === 'TEACHER' ? user.teacher_id : null
      }
    );
    const bonus = await query(
      `SELECT b.*,a.full_name FROM ${this.bonusTable} b JOIN teacher t ON t.teacher_id=b.teacher_id JOIN account a ON a.account_id=t.account_id WHERE period=@period AND (@teacher IS NULL OR b.teacher_id=@teacher)`,
      {
        period,
        teacher: user.role === 'TEACHER' ? user.teacher_id : null
      }
    );
    return {
      sessions,
      bonus,
      period,
      missing_rate: sessions.some(s => s.effective_rate === null)
    };
  }

  public async approveSession(user: SessionUser, id: number, approved: boolean): Promise<{ message: string }> {
    return transaction(async tx => {
      const [s] = await query(
        'SELECT s.*,e.starts_at,g.format FROM teaching_session s WITH(UPDLOCK,HOLDLOCK) JOIN schedule_event e ON e.event_id=s.event_id JOIN class_group g ON g.class_id=s.class_id WHERE session_id=@id',
        { id },
        tx
      );
      if (!s?.recorded_at) Validator.invalid('SESSION_UNRECORDED', 'Buổi chưa được ghi nhận.');
      let rate: number | null = null;
      if (approved) {
        const rates = await query(
          `SELECT * FROM ${this.rateTable} WHERE teacher_id=@t AND class_format=@f AND valid_from<=CAST(@at AS DATE) AND (valid_to IS NULL OR valid_to>=CAST(@at AS DATE))`,
          {
            t: s.teacher_id,
            f: s.format,
            at: new Date(new Date(s.starts_at).getTime() + 7 * 3600000)
          },
          tx
        );
        if (rates.length !== 1) Validator.invalid('RATE_REQUIRED', 'Cần đúng một mức rate có hiệu lực cho buổi dạy.');
        rate = rates[0].hourly_rate;
      }
      await query(
        'UPDATE teaching_session SET approval_status=@status,approved_by=@u,hourly_rate=@rate WHERE session_id=@id',
        {
          id,
          status: approved ? 'APPROVED' : 'REJECTED',
          u: user.account_id,
          rate
        },
        tx
      );
      await this.accessService.audit(user, 'SESSION_APPROVAL', 'teaching_session', id, String(approved), tx);
      return { message: 'Đã cập nhật duyệt buổi dạy.' };
    });
  }

  public async listRates(): Promise<any[]> {
    return query(
      `SELECT r.*,a.full_name FROM ${this.rateTable} r JOIN teacher t ON t.teacher_id=r.teacher_id JOIN account a ON a.account_id=t.account_id ORDER BY valid_from DESC`
    );
  }

  public async addRate(user: SessionUser, body: Record<string, any>): Promise<{ message: string }> {
    const teacher = Validator.integer(body.teacher_id);
    const rate = Validator.number(body.hourly_rate);
    const from = Validator.date(body.valid_from);
    const to = body.valid_to ? Validator.date(body.valid_to) : null;
    if (rate === null || rate < 0 || !['GROUP', 'INDIVIDUAL', 'SC'].includes(body.class_format) || (to && to < from)) {
      Validator.invalid('RATE_INVALID', 'Mức trả hoặc thời gian hiệu lực không hợp lệ.');
    }
    await transaction(async tx => {
      const overlaps = await query(
        `SELECT rate_id FROM ${this.rateTable} WITH(UPDLOCK,HOLDLOCK) WHERE teacher_id=@t AND class_format=@f AND valid_from<=COALESCE(@to,CAST('9999-12-31' AS DATE)) AND (valid_to IS NULL OR valid_to>=@from)`,
        { t: teacher, f: body.class_format, from, to },
        tx
      );
      if (overlaps.length) Validator.invalid('RATE_OVERLAP', 'Rate bị chồng lấn khoảng hiệu lực.', 409);
      await query(
        `INSERT ${this.rateTable}(teacher_id,class_format,hourly_rate,valid_from,valid_to) VALUES(@t,@f,@rate,@from,@to)`,
        { t: teacher, f: body.class_format, rate, from, to },
        tx
      );
      await this.accessService.audit(user, 'RATE_CREATE', 'teacher', teacher, '', tx);
    });
    return { message: 'Đã lưu rate.' };
  }

  public async addBonus(user: SessionUser, body: Record<string, any>): Promise<{ message: string }> {
    const teacher = Validator.integer(body.teacher_id);
    const amount = Validator.number(body.amount);
    const period = Validator.text(body.period, 7);
    if (amount === null || amount < 0 || !/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) {
      Validator.invalid('BONUS_INVALID', 'Khoản thưởng hoặc tháng không hợp lệ.');
    }
    await transaction(async tx => {
      await query(
        `INSERT ${this.bonusTable}(teacher_id,period,amount,reason,approved,created_by) VALUES(@t,@p,@amount,@reason,1,@u)`,
        {
          t: teacher,
          p: period,
          amount,
          reason: Validator.text(body.reason, 500),
          u: user.account_id
        },
        tx
      );
      await this.accessService.audit(user, 'BONUS_CREATE', 'teacher', teacher, '', tx);
    });
    return { message: 'Đã lưu khoản thưởng.' };
  }

  public async endRate(user: SessionUser, id: number, body: Record<string, any>): Promise<{ message: string }> {
    const end = Validator.date(body.valid_to);
    await transaction(async tx => {
      const [r] = await query(`SELECT * FROM ${this.rateTable} WITH(UPDLOCK,HOLDLOCK) WHERE rate_id=@id`, { id }, tx);
      if (!r) Validator.invalid('RATE_MISSING', 'Không có rate.', 404);
      if (end < new Date(r.valid_from)) Validator.invalid('RATE_INVALID', 'Ngày kết thúc trước ngày hiệu lực.');
      const overlaps = await query(
        `SELECT rate_id FROM ${this.rateTable} WHERE teacher_id=@t AND class_format=@f AND rate_id<>@id AND valid_from<=@end AND (valid_to IS NULL OR valid_to>=@from)`,
        { t: r.teacher_id, f: r.class_format, id, end, from: r.valid_from },
        tx
      );
      if (overlaps.length) Validator.invalid('RATE_OVERLAP', 'Khoảng hiệu lực chồng rate khác.');
      await query(`UPDATE ${this.rateTable} SET valid_to=@end WHERE rate_id=@id`, { id, end }, tx);
      await this.accessService.audit(user, 'RATE_END', 'teacher_rate', id, '', tx);
    });
    return { message: 'Đã cập nhật ngày kết thúc rate.' };
  }
}

export const payrollModel = new PayrollModel(accessService);
