import type { Request, Response } from 'express';
import { config } from '../config/appConfig.ts';
import { AuthModel, authModel } from '../models/AuthModel.ts';
import { AuthMiddleware, authMiddleware } from '../middlewares/authMiddleware.ts';

export class AuthController {
  private readonly authModel: AuthModel;
  private readonly middleware: AuthMiddleware;
  private readonly cookieName: string;
  private readonly sessionMaxAgeMs: number;

  constructor(model: AuthModel = authModel, mw: AuthMiddleware = authMiddleware) {
    this.authModel = model;
    this.middleware = mw;
    this.cookieName = 'app_session';
    this.sessionMaxAgeMs = 12 * 3600000;
  }

  private session(res: Response, value: Record<string, any>): Record<string, any> {
    if (value.sessionToken) {
      res.cookie(this.cookieName, value.sessionToken, {
        httpOnly: true,
        secure: config.production,
        sameSite: 'lax',
        path: '/',
        maxAge: this.sessionMaxAgeMs
      });
      delete value.sessionToken;
    }
    return value;
  }

  public register = async (req: Request) => {
    return this.authModel.register(req.body);
  };

  public verifyEmail = async (req: Request) => {
    return this.authModel.verify(req.body.token);
  };

  public login = async (req: Request, res: Response) => {
    return this.session(res, await this.authModel.login(req.body));
  };

  public verifyLogin = async (req: Request, res: Response) => {
    return this.session(res, await this.authModel.finishLogin(req.body));
  };

  public forgotPassword = async (req: Request) => {
    return this.authModel.forgot(req.body);
  };

  public resetPassword = async (req: Request) => {
    return this.authModel.reset(req.body);
  };

  public me = async (req: Request) => {
    return req.user;
  };

  public getProfile = async (req: Request) => {
    return this.authModel.profile(req.user as any);
  };

  public updateProfile = async (req: Request) => {
    return this.authModel.profile(req.user as any, req.body);
  };

  public parentContact = async (req: Request) => {
    return this.authModel.parentContact(req.user as any, req.body);
  };

  public logout = async (req: Request, res: Response) => {
    await this.authModel.deleteSession(this.middleware.cookie(req, this.cookieName));
    res.clearCookie(this.cookieName, {
      path: '/',
      httpOnly: true,
      secure: config.production,
      sameSite: 'lax'
    });
    return { message: 'Đã đăng xuất.' };
  };
}

export const authController = new AuthController(authModel, authMiddleware);
