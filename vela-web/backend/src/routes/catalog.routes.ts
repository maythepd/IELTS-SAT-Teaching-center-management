import { Router } from 'express';
import { catalogController } from '../controllers/CatalogController.ts';
import { authMiddleware } from '../middlewares/authMiddleware.ts';

export const catalogRouter = Router();

catalogRouter.get('/courses', authMiddleware.handle(catalogController.listPublicCourses));
catalogRouter.get('/courses/:id', authMiddleware.handle(catalogController.getCourseDetail));
