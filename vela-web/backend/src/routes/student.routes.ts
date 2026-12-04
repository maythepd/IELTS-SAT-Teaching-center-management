import { Router } from 'express';
import { studentController } from '../controllers/StudentController.ts';
import { authMiddleware } from '../middlewares/authMiddleware.ts';

export const studentRouter = Router();

studentRouter.use(authMiddleware.role('STUDENT'));
studentRouter.get('/classes', authMiddleware.handle(studentController.listClasses));
studentRouter.get('/classes/:id', authMiddleware.handle(studentController.getClassDetail));
studentRouter.get('/classes/:id/materials', authMiddleware.handle(studentController.listMaterials));
studentRouter.get('/classes/:id/assignments', authMiddleware.handle(studentController.listAssignments));
studentRouter.get('/assignments/:id', authMiddleware.handle(studentController.getAssignmentDetail));
studentRouter.post('/assignments/:id/submission', authMiddleware.handle(studentController.submitAssignment));
studentRouter.get('/submissions', authMiddleware.handle(studentController.listSubmissions));
studentRouter.post('/enrollments', authMiddleware.handle(studentController.enroll));
studentRouter.get('/enrollments', authMiddleware.handle(studentController.listEnrollments));
studentRouter.get('/enrollments/:id', authMiddleware.handle(studentController.getEnrollmentDetail));
studentRouter.post('/enrollments/:id/payment', authMiddleware.handle(studentController.requestPayment));
studentRouter.get('/progress', authMiddleware.handle(studentController.getProgress));
studentRouter.get('/progress/:id', authMiddleware.handle(studentController.getAssessmentDetail));
studentRouter.get('/events', authMiddleware.handle(studentController.listEvents));
studentRouter.get('/tests', authMiddleware.handle(studentController.listTests));
studentRouter.get('/tests/:id', authMiddleware.handle(studentController.getTestDetail));
studentRouter.post('/tests/:id/start', authMiddleware.handle(studentController.startTest));
studentRouter.get('/attempts', authMiddleware.handle(studentController.listAttempts));
studentRouter.get('/attempts/:id', authMiddleware.handle(studentController.getAttempt));
studentRouter.put('/attempts/:id/answers', authMiddleware.handle(studentController.saveAnswers));
studentRouter.post('/attempts/:id/submit', authMiddleware.handle(studentController.submitTest));
studentRouter.post('/attempts/:id/violation', authMiddleware.handle(studentController.recordViolation));
