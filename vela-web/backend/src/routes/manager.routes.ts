import { Router } from 'express';
import { managerController } from '../controllers/ManagerController.ts';
import { authMiddleware } from '../middlewares/authMiddleware.ts';

export const managerRouter = Router();

managerRouter.use(authMiddleware.role('MANAGER'));
managerRouter.use(authMiddleware.managerCoursePermission);

managerRouter.get('/dashboard', authMiddleware.handle(managerController.getDashboard));
managerRouter.get('/accounts', authMiddleware.handle(managerController.listAccounts));
managerRouter.post('/accounts', authMiddleware.handle(managerController.createAccount));
managerRouter.patch('/accounts/:id', authMiddleware.handle(managerController.updateAccount));
managerRouter.get('/accounts/:id/permissions', authMiddleware.handle(managerController.getPermissions));
managerRouter.put('/accounts/:id/permissions', authMiddleware.handle(managerController.setPermissions));
managerRouter.get('/courses', authMiddleware.handle(managerController.listCourses));
managerRouter.get('/courses/:id', authMiddleware.handle(managerController.getCourseDetail));
managerRouter.post('/courses', authMiddleware.handle(managerController.createCourse));
managerRouter.patch('/courses/:id', authMiddleware.handle(managerController.updateCourse));
managerRouter.post('/courses/:id/classes', authMiddleware.handle(managerController.createClass));
managerRouter.patch('/courses/:course/classes/:id', authMiddleware.handle(managerController.updateClass));
managerRouter.get('/enrollments', authMiddleware.handle(managerController.listEnrollments));
managerRouter.post('/enrollments', authMiddleware.handle(managerController.createEnrollment));
managerRouter.post('/enrollments/:id/confirm-offline', authMiddleware.handle(managerController.confirmOfflinePayment));
managerRouter.put('/enrollments/:id/approval', authMiddleware.handle(managerController.approveEnrollment));
managerRouter.get('/payments', authMiddleware.handle(managerController.listPayments));
managerRouter.get('/payment-events', authMiddleware.handle(managerController.listPaymentEvents));
managerRouter.get('/payroll', authMiddleware.handle(managerController.getPayroll));
managerRouter.put('/sessions/:id/approval', authMiddleware.handle(managerController.approveSession));
managerRouter.get('/rates', authMiddleware.handle(managerController.listRates));
managerRouter.patch('/rates/:id', authMiddleware.handle(managerController.updateRate));
managerRouter.post('/rates', authMiddleware.handle(managerController.addRate));
managerRouter.post('/bonuses', authMiddleware.handle(managerController.addBonus));
managerRouter.get('/email-status', authMiddleware.handle(managerController.listEmailStatus));
managerRouter.post('/email-status/:id/retry', authMiddleware.handle(managerController.retryEmail));
managerRouter.get('/audit', authMiddleware.handle(managerController.listAuditLogs));
managerRouter.get('/maintenance', authMiddleware.handle(managerController.listMaintenanceRuns));
