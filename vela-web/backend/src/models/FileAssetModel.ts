import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { config } from '../config/appConfig.ts';
import { query } from '../database/db_connection.ts';
import { SecurityUtil } from '../utils/security.ts';
import { Validator } from '../utils/errors.ts';
import { AccessService, accessService } from '../services/AccessService.ts';
import type { FileAssetRecord, SessionUser } from '../types/domain.ts';

export class FileAssetModel {
  private readonly tableName: string;
  private readonly allowedMimeTypes: ReadonlySet<string>;
  private readonly accessService: AccessService;

  constructor(access: AccessService = accessService) {
    this.tableName = 'file_asset';
    this.allowedMimeTypes = new Set([
      'application/pdf',
      'text/plain',
      'image/png',
      'image/jpeg',
      'audio/mpeg',
      'audio/mp3',
      'audio/wav',
      'audio/x-wav',
      'audio/mp4',
      'audio/webm',
      'audio/ogg',
      'video/webm',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ]);
    this.accessService = access;
  }

  public async upload(user: SessionUser, file: Express.Multer.File | undefined): Promise<{ file_id: number }> {
    if (!file) Validator.invalid('FILE_REQUIRED', 'Chưa chọn file.');
    if (!this.allowedMimeTypes.has(file.mimetype)) Validator.invalid('FILE_TYPE', 'Loại file chưa được hỗ trợ.');
    const key = randomUUID() + '.enc';
    await fs.mkdir(config.dataPath, { recursive: true });
    const filename = path.join(config.dataPath, key);
    await fs.writeFile(filename, SecurityUtil.encrypt(file.buffer));
    try {
      const [f] = await query(
        `INSERT ${this.tableName}(storage_key,original_name,mime_type,byte_size,uploaded_by) OUTPUT INSERTED.file_id VALUES(@key,@name,@mime,@size,@u)`,
        {
          key,
          name: path.basename(file.originalname).slice(0, 200),
          mime: file.mimetype,
          size: file.size,
          u: user.account_id
        }
      );
      return f;
    } catch (error) {
      try {
        await fs.unlink(filename);
      } catch (cleanupError: any) {
        console.error(
          JSON.stringify({
            code: 'FILE_CLEANUP',
            key,
            message: cleanupError.code
          })
        );
      }
      throw error;
    }
  }

  public async download(user: SessionUser, id: number): Promise<FileAssetRecord & { buffer: Buffer }> {
    const [f] = await query(`SELECT * FROM ${this.tableName} WHERE file_id=@id`, { id });
    if (!f) Validator.invalid('FILE_MISSING', 'Không có file.', 404);
    if (user.role !== 'MANAGER' && f.uploaded_by !== user.account_id) {
      const material = await query('SELECT class_id FROM course_material WHERE file_id=@id', { id });
      const submission = await query(
        'SELECT a.class_id,s.student_id FROM assignment_submission s JOIN assignment a ON a.assignment_id=s.assignment_id WHERE s.file_id=@id',
        { id }
      );
      const answer = await query(
        'SELECT t.class_id,a.student_id FROM test_answer ans JOIN test_attempt a ON a.attempt_id=ans.attempt_id JOIN practice_test t ON t.test_id=a.test_id WHERE ans.file_id=@id',
        { id }
      );
      const testMedia = await query(
        'SELECT t.class_id FROM test_question q JOIN practice_test t ON t.test_id=q.test_id WHERE q.media_url LIKE @urlPattern',
        { urlPattern: '%/api/files/' + id }
      );
      let allowed = false;
      for (const m of [...material, ...testMedia]) {
        try {
          await this.accessService.classAccess(user, m.class_id);
          allowed = true;
          break;
        } catch (e: any) {
          if (e.status !== 403) throw e;
        }
      }
      for (const s of [...submission, ...answer]) {
        if (user.role === 'STUDENT' && s.student_id === user.student_id) {
          allowed = true;
        } else if (user.role === 'TEACHER') {
          try {
            await this.accessService.classAccess(user, s.class_id);
            allowed = true;
          } catch (e: any) {
            if (e.status !== 403) throw e;
          }
        }
      }
      if (!allowed) Validator.invalid('FILE_FORBIDDEN', 'Không được tải file này.', 403);
    }
    return {
      ...f,
      buffer: SecurityUtil.decrypt(await fs.readFile(path.join(config.dataPath, f.storage_key)))
    };
  }
}

export const fileAssetModel = new FileAssetModel(accessService);
