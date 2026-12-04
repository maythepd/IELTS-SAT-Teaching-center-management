import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { config } from '../config/appConfig.ts';
import { AuthModel, authModel } from '../models/AuthModel.ts';
import { AccountModel, accountModel } from '../models/AccountModel.ts';
import { BusinessError } from '../utils/errors.ts';

export class AuthMiddleware {
  private readonly authModel: AuthModel;
  private readonly accountModel: AccountModel;
  public readonly sessionCookieName: string;

  constructor(auth: AuthModel = authModel, account: AccountModel = accountModel) {
    this.authModel = auth;
    this.accountModel = account;
    this.sessionCookieName = 'app_session';
  }

  public requestId = (req: Request, res: Response, next: NextFunction): void => {
    req.requestId = randomUUID();
    res.setHeader('X-Request-ID', req.requestId);
    next();
  };

  public cookie(req: Request, name: string): string | null {
    const value = (req.headers.cookie || '')
      .split(';')
      .map(x => x.trim())
      .find(x => x.startsWith(name + '='));
    return value ? decodeURIComponent(value.slice(name.length + 1)) : null;
  }

  public authenticate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    req.user = (await this.authModel.currentUser(this.cookie(req, this.sessionCookieName), req.path !== '/logout')) ?? undefined;
    if (!req.user) {
      res.status(401).json({
        ok: false,
        error: {
          code: 'LOGIN_REQUIRED',
          message: 'Vui lòng đăng nhập.'
        }
      });
      return;
    }
    next();
  };

  public role(...roles: string[]): RequestHandler {
    return (req: Request, res: Response, next: NextFunction) => {
      if (!req.user || !roles.includes(req.user.role)) {
        res.status(403).json({
          ok: false,
          error: {
            code: 'FORBIDDEN',
            message: 'Bạn không có quyền thao tác.'
          }
        });
        return;
      }
      next();
    };
  }

  public csrf = (req: Request, res: Response, next: NextFunction): void => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    if (req.headers.origin && req.headers.origin !== new URL(config.appUrl).origin) {
      res.status(403).json({
        ok: false,
        error: {
          code: 'ORIGIN',
          message: 'Nguồn yêu cầu không hợp lệ.'
        }
      });
      return;
    }
    if (req.headers['x-csrf-token'] !== req.user?.csrf_token) {
      res.status(403).json({
        ok: false,
        error: {
          code: 'CSRF',
          message: 'Phiên form đã hết hạn, vui lòng tải lại trang.'
        }
      });
      return;
    }
    next();
  };

  public authOrigin = (req: Request, res: Response, next: NextFunction): void => {
    if (req.headers.origin && req.headers.origin !== new URL(config.appUrl).origin) {
      res.status(403).json({
        ok: false,
        error: {
          message: 'Nguồn yêu cầu không hợp lệ.'
        }
      });
      return;
    }
    next();
  };

  public teacherPermission = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    if (req.method !== 'GET' && req.user) {
      const p = req.path;
      const code = p.includes('target')
        ? 'TARGET_WRITE'
        : p.includes('courses')
        ? 'COURSE_WRITE'
        : p.includes('grade')
        ? 'GRADING_WRITE'
        : p.includes('tests')
        ? 'TEST_WRITE'
        : p.includes('events')
        ? 'SCHEDULE_WRITE'
        : p.includes('report')
        ? 'REPORT_WRITE'
        : p.includes('record')
        ? 'SESSION_WRITE'
        : 'LEARNING_WRITE';
      await this.accountModel.checkPermission(req.user as any, code);
    }
    next();
  };

  public managerCoursePermission = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    if (req.method !== 'GET' && req.path.startsWith('/courses') && req.user) {
      await this.accountModel.checkPermission(req.user as any, 'COURSE_WRITE');
    }
    next();
  };

  public errors = (error: any, req: Request, res: Response, next: NextFunction): void => {
    if (res.headersSent) return next(error);
    const known = error instanceof BusinessError;
    const duplicate = [2601, 2627].includes(error.number);
    const badJson = error.type === 'entity.parse.failed';
    const status = known
      ? error.status
      : badJson
      ? 400
      : duplicate || error.number === 1205
      ? 409
      : error.code === 'LIMIT_FILE_SIZE'
      ? 413
      : ['ESOCKET', 'ETIMEOUT', 'ECONNCLOSED', 'ELOGIN', 'ENOTOPEN'].includes(error.code)
      ? 503
      : 500;
    if (!known) {
      console.error(
        JSON.stringify({
          level: 'error',
          requestId: req.requestId,
          route: req.path,
          code: error.code || 'UNEXPECTED',
          name: error.name,
          number: error.number,
          location: String(error.stack || '')
            .split('\n')
            .find(line => line.trim().startsWith('at '))
        })
      );
    }
    res.status(status).json({
      ok: false,
      error: {
        code: known
          ? error.code
          : badJson
          ? 'INVALID_JSON'
          : duplicate
          ? 'CONFLICT'
          : status === 413
          ? 'FILE_TOO_LARGE'
          : status === 503
          ? 'SERVICE_UNAVAILABLE'
          : 'INTERNAL_ERROR',
        message: known
          ? error.message
          : badJson
          ? 'Nội dung JSON không hợp lệ.'
          : duplicate
          ? 'Bản ghi đã tồn tại hoặc vừa được cập nhật.'
          : status === 413
          ? 'File vượt giới hạn 10 MB.'
          : status === 503
          ? 'Dịch vụ tạm thời chưa sẵn sàng. Hãy thử lại.'
          : 'Không thể xử lý yêu cầu. Vui lòng cung cấp requestId để kiểm tra.',
        fieldErrors: known ? error.fields : {}
      },
      requestId: req.requestId
    });
  };

  public handle(work: (req: Request, res: Response) => Promise<any>): RequestHandler {
    return async (req: Request, res: Response) => {
      const value = await work(req, res);
      if (!res.headersSent) {
        res.json({
          ok: true,
          data: value
        });
      }
    };
  }
}

export const authMiddleware = new AuthMiddleware(authModel, accountModel);
