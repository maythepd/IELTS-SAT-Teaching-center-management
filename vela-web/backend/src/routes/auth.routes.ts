import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authController } from '../controllers/AuthController.ts';
import { authMiddleware } from '../middlewares/authMiddleware.ts';

export const authRouter = Router();

authRouter.use(authMiddleware.authOrigin);
authRouter.use(
  ['/login', '/login/verify', '/register', '/forgot-password', '/reset-password'],
  rateLimit({
    windowMs: 15 * 60000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      ok: false,
      error: {
        code: 'RATE_LIMIT',
        message: 'Quá nhiều yêu cầu. Thử lại sau.'
      }
    }
  })
);

authRouter.post('/register', authMiddleware.handle(authController.register));
authRouter.post('/verify-email', authMiddleware.handle(authController.verifyEmail));
authRouter.post('/login', authMiddleware.handle(authController.login));
authRouter.post('/login/verify', authMiddleware.handle(authController.verifyLogin));
authRouter.post('/forgot-password', authMiddleware.handle(authController.forgotPassword));
authRouter.post('/reset-password', authMiddleware.handle(authController.resetPassword));
authRouter.get('/me', authMiddleware.authenticate, authMiddleware.handle(authController.me));

authRouter.use(authMiddleware.authenticate, authMiddleware.csrf);
authRouter.get('/profile', authMiddleware.handle(authController.getProfile));
authRouter.patch('/profile', authMiddleware.handle(authController.updateProfile));
authRouter.post('/parent-contact', authMiddleware.handle(authController.parentContact));
authRouter.post('/logout', authMiddleware.handle(authController.logout));
