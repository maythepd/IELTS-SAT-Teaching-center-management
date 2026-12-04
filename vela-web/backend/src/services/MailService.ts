import { query } from '../database/db_connection.ts';
import { SecurityUtil } from '../utils/security.ts';

export class MailService {
  private readonly outboxTable: string;

  constructor() {
    this.outboxTable = 'email_outbox';
  }

  public async queueMail(
    recipient: string,
    subject: string,
    body: string,
    key: string,
    kind: string = 'NOTICE',
    parentId: number | null = null,
    tx: any = null
  ): Promise<void> {
    await query(
      `IF NOT EXISTS(SELECT 1 FROM ${this.outboxTable} WITH(UPDLOCK,HOLDLOCK) WHERE dedupe_key=@key)
 INSERT ${this.outboxTable}(kind,parent_id,recipient,subject,protected_payload,dedupe_key) VALUES(@kind,@parent,@recipient,@subject,@payload,@key)`,
      {
        kind,
        parent: parentId,
        recipient,
        subject,
        payload: SecurityUtil.seal({ body }),
        key
      },
      tx
    );
  }
}

export const mailService = new MailService();
