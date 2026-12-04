import { Router } from 'express';
import multer from 'multer';
import { fileController } from '../controllers/FileController.ts';
import { authMiddleware } from '../middlewares/authMiddleware.ts';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 1
  }
});

export const fileRouter = Router();

fileRouter.post('/', upload.single('file'), authMiddleware.handle(fileController.uploadFile));
fileRouter.get('/:id', authMiddleware.handle(fileController.downloadFile));
