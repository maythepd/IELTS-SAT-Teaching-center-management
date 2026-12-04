import express from 'express';
import rateLimit from 'express-rate-limit';
import { authMiddleware } from './middlewares/authMiddleware.ts';
import { authRouter } from './routes/auth.routes.ts';
import { catalogRouter } from './routes/catalog.routes.ts';
import { studentRouter } from './routes/student.routes.ts';
import { teacherRouter } from './routes/teacher.routes.ts';
import { managerRouter } from './routes/manager.routes.ts';
import { fileRouter } from './routes/file.routes.ts';
import { systemController } from './controllers/SystemController.ts';

export const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 'loopback');
app.use(authMiddleware.requestId);
app.use(express.json({ limit: '2mb' }));
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Cache-Control', 'no-store');
  next();
});

app.get('/api/health', authMiddleware.handle(systemController.health));
app.post('/api/payments/webhook', systemController.paymentWebhook);
app.use('/api/auth', authRouter);
app.use('/api/catalog', catalogRouter);

app.use(
  '/api',
  authMiddleware.authenticate,
  authMiddleware.csrf,
  rateLimit({
    windowMs: 60000,
    limit: 600,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      ok: false,
      error: {
        code: 'RATE_LIMIT',
        message: 'Quá nhiều yêu cầu, hãy thử lại sau.'
      }
    }
  })
);

app.use('/api/student', studentRouter);
app.use('/api/teacher', teacherRouter);
app.use('/api/manager', managerRouter);
app.use('/api/files', fileRouter);

app.use(systemController.notFound);
app.use(authMiddleware.errors);
