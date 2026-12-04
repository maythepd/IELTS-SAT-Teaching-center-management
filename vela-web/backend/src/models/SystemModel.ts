import { query } from '../database/db_connection.ts';

export class SystemModel {
  private readonly maxEmailRows: number;
  private readonly maxAuditRows: number;
  private readonly maxMaintenanceRows: number;

  constructor() {
    this.maxEmailRows = 200;
    this.maxAuditRows = 200;
    this.maxMaintenanceRows = 60;
  }

  public async checkHealth(): Promise<{ ready: boolean }> {
    await query('SELECT 1 ok');
    return { ready: true };
  }

  public async listEmailStatus(): Promise<any[]> {
    return query(
      `SELECT TOP ${this.maxEmailRows} email_id,kind,recipient,status,attempts,last_error,next_attempt_at,sent_at FROM email_outbox ORDER BY email_id DESC`
    );
  }

  public async retryEmail(id: number): Promise<{ message: string }> {
    await query(
      "UPDATE email_outbox SET status='PENDING',attempts=0,next_attempt_at=SYSUTCDATETIME(),lease_until=NULL WHERE email_id=@id AND status IN ('FAILED','RETRY')",
      { id }
    );
    return { message: 'Đã đưa email vào hàng đợi thử lại.' };
  }

  public async listAuditLogs(): Promise<any[]> {
    return query(`SELECT TOP ${this.maxAuditRows} * FROM audit_log ORDER BY audit_id DESC`);
  }

  public async listMaintenanceRuns(): Promise<any[]> {
    return query(`SELECT TOP ${this.maxMaintenanceRows} * FROM maintenance_run ORDER BY created_at DESC`);
  }
}

export const systemModel = new SystemModel();
