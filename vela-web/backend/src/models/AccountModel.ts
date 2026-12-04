import { query, transaction } from '../database/db_connection.ts';
import { Validator } from '../utils/errors.ts';
import { SecurityUtil } from '../utils/security.ts';
import { AccessService, accessService } from '../services/AccessService.ts';
import type { AccountRecord, SessionUser } from '../types/domain.ts';

export class AccountModel {
  private readonly tableName: string;
  public readonly permissionCodes: readonly string[];
  private readonly accessService: AccessService;

  constructor(access: AccessService = accessService) {
    this.tableName = 'account';
    this.permissionCodes = [
      'COURSE_WRITE',
      'LEARNING_WRITE',
      'GRADING_WRITE',
      'TARGET_WRITE',
      'SCHEDULE_WRITE',
      'SESSION_WRITE',
      'REPORT_WRITE',
      'TEST_WRITE'
    ];
    this.accessService = access;
  }

  public async findAll(): Promise<AccountRecord[]> {
    return query(
      `SELECT a.account_id,a.full_name,a.email,a.role,a.status,t.teacher_id,s.student_id FROM ${this.tableName} a LEFT JOIN teacher t ON t.account_id=a.account_id LEFT JOIN student s ON s.account_id=a.account_id ORDER BY a.account_id DESC`
    );
  }

  public async save(user: SessionUser, body: Record<string, any>, id: number | null = null): Promise<{ account_id: number }> {
    const name = Validator.text(body.full_name, 120);
    const e = Validator.email(body.email);
    const role = Validator.text(body.role, 12);
    const status = Validator.text(body.status, 30);
    if (
      !name ||
      !['STUDENT', 'TEACHER', 'MANAGER'].includes(role) ||
      !['ACTIVE', 'LOCKED', 'PENDING_VERIFICATION', 'PENDING_APPROVAL'].includes(status)
    ) {
      Validator.invalid('ACCOUNT_INVALID', 'Kiểm tra tên, vai trò và trạng thái.');
    }
    return transaction(async tx => {
      let accountId = id as number;
      if (id) {
        const [a] = await query(
          `SELECT * FROM ${this.tableName} WITH(UPDLOCK,HOLDLOCK) WHERE account_id=@id`,
          { id },
          tx
        );
        if (!a) Validator.invalid('ACCOUNT_MISSING', 'Không có tài khoản.', 404);
        if (a.role !== role) {
          Validator.invalid(
            'ROLE_CHANGE_REQUIRES_MIGRATION',
            'Để giữ lịch sử, không đổi role hồ sơ đã tạo; dùng quyền riêng hoặc tài khoản khác.'
          );
        }
        if (id === user.account_id && status !== 'ACTIVE') {
          Validator.invalid('SELF_LOCK', 'Không tự khóa tài khoản đang dùng.');
        }
        await query(
          `UPDATE ${this.tableName} SET full_name=@name,email=@e,status=@status WHERE account_id=@id`,
          { id, name, e, status },
          tx
        );
        if (status !== 'ACTIVE') {
          await query('DELETE login_session WHERE account_id=@id', { id }, tx);
        }
      } else {
        if (typeof body.password !== 'string' || body.password.length < 6) {
          Validator.invalid('PASSWORD_REQUIRED', 'Mật khẩu khởi tạo cần ít nhất 6 ký tự.');
        }
        const [a] = await query(
          `INSERT ${this.tableName}(email,full_name,password_hash,role,status) OUTPUT INSERTED.account_id VALUES(@e,@name,@p,@role,@status)`,
          {
            e,
            name,
            p: SecurityUtil.passwordHash(body.password),
            role,
            status
          },
          tx
        );
        accountId = a.account_id;
        if (role === 'STUDENT') await query('INSERT student(account_id) VALUES(@id)', { id: accountId }, tx);
        if (role === 'TEACHER') await query('INSERT teacher(account_id) VALUES(@id)', { id: accountId }, tx);
      }
      await this.accessService.audit(user, id ? 'ACCOUNT_EDIT' : 'ACCOUNT_CREATE', 'account', accountId, '', tx);
      return { account_id: accountId };
    });
  }

  public async getPermissions(accountId: number): Promise<any[]> {
    return query('SELECT permission_code,allowed FROM account_permission WHERE account_id=@id', { id: accountId });
  }

  public async setPermissions(user: SessionUser, id: number, body: Record<string, any>): Promise<{ message: string }> {
    if (!Array.isArray(body.permissions)) Validator.invalid('PERMISSION_INVALID', 'Cần danh sách quyền.');
    await transaction(async tx => {
      await query('DELETE account_permission WHERE account_id=@id', { id }, tx);
      for (const p of body.permissions) {
        if (!this.permissionCodes.includes(p.code) || typeof p.allowed !== 'boolean') {
          Validator.invalid('PERMISSION_INVALID', 'Quyền không hợp lệ.');
        }
        await query(
          'INSERT account_permission(account_id,permission_code,allowed) VALUES(@id,@code,@allowed)',
          { id, code: p.code, allowed: p.allowed },
          tx
        );
      }
      await this.accessService.audit(user, 'PERMISSION_EDIT', 'account', id, '', tx);
    });
    return { message: 'Đã cập nhật quyền.' };
  }

  public async checkPermission(user: SessionUser, code: string): Promise<void> {
    const [override] = await query(
      'SELECT allowed FROM account_permission WHERE account_id=@id AND permission_code=@code',
      { id: user.account_id, code }
    );
    if (override && !override.allowed) {
      Validator.invalid('PERMISSION_DENIED', 'Tài khoản đã bị thu hồi quyền thao tác này.', 403);
    }
  }
}

export const accountModel = new AccountModel(accessService);
