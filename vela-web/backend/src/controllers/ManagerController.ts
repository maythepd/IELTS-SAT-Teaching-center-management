import type { Request } from 'express';
import { Validator } from '../utils/errors.ts';
import { DashboardModel, dashboardModel } from '../models/DashboardModel.ts';
import { AccountModel, accountModel } from '../models/AccountModel.ts';
import { CourseModel, courseModel } from '../models/CourseModel.ts';
import { EnrollmentPaymentModel, enrollmentPaymentModel } from '../models/EnrollmentPaymentModel.ts';
import { PayrollModel, payrollModel } from '../models/PayrollModel.ts';
import { SystemModel, systemModel } from '../models/SystemModel.ts';

export class ManagerController {
  private readonly dashboardModel: DashboardModel;
  private readonly accountModel: AccountModel;
  private readonly courseModel: CourseModel;
  private readonly enrollmentPaymentModel: EnrollmentPaymentModel;
  private readonly payrollModel: PayrollModel;
  private readonly systemModel: SystemModel;

  constructor(
    dashboards: DashboardModel = dashboardModel,
    accounts: AccountModel = accountModel,
    courses: CourseModel = courseModel,
    payments: EnrollmentPaymentModel = enrollmentPaymentModel,
    payroll: PayrollModel = payrollModel,
    system: SystemModel = systemModel
  ) {
    this.dashboardModel = dashboards;
    this.accountModel = accounts;
    this.courseModel = courses;
    this.enrollmentPaymentModel = payments;
    this.payrollModel = payroll;
    this.systemModel = system;
  }

  public getDashboard = async (req: Request) => {
    return this.dashboardModel.getManagerDashboard(String(req.query.period || ''));
  };

  public listAccounts = async () => {
    return this.accountModel.findAll();
  };

  public createAccount = async (req: Request) => {
    return this.accountModel.save(req.user as any, req.body);
  };

  public updateAccount = async (req: Request) => {
    return this.accountModel.save(req.user as any, req.body, Validator.integer(req.params.id));
  };

  public getPermissions = async (req: Request) => {
    return this.accountModel.getPermissions(Validator.integer(req.params.id));
  };

  public setPermissions = async (req: Request) => {
    return this.accountModel.setPermissions(req.user as any, Validator.integer(req.params.id), req.body);
  };

  public listCourses = async (req: Request) => {
    return this.courseModel.listCourses(req.user as any, req.query.keyword);
  };

  public getCourseDetail = async (req: Request) => {
    return this.courseModel.courseDetail(Validator.integer(req.params.id));
  };

  public createCourse = async (req: Request) => {
    return this.courseModel.saveCourse(req.user as any, req.body);
  };

  public updateCourse = async (req: Request) => {
    return this.courseModel.saveCourse(req.user as any, req.body, Validator.integer(req.params.id));
  };

  public createClass = async (req: Request) => {
    return this.courseModel.saveClass(req.user as any, Validator.integer(req.params.id), req.body);
  };

  public updateClass = async (req: Request) => {
    return this.courseModel.saveClass(
      req.user as any,
      Validator.integer(req.params.course),
      req.body,
      Validator.integer(req.params.id)
    );
  };

  public listEnrollments = async () => {
    return this.enrollmentPaymentModel.listAllEnrollments();
  };

  public createEnrollment = async (req: Request) => {
    return this.enrollmentPaymentModel.enrollOffline(req.user as any, req.body);
  };

  public confirmOfflinePayment = async (req: Request) => {
    return this.enrollmentPaymentModel.offline(req.user as any, Validator.integer(req.params.id), req.body);
  };

  public approveEnrollment = async (req: Request) => {
    return this.enrollmentPaymentModel.approveEnrollment(
      req.user as any,
      Validator.integer(req.params.id),
      req.body.approved === true
    );
  };

  public listPayments = async () => {
    return this.enrollmentPaymentModel.listAllPayments();
  };

  public listPaymentEvents = async () => {
    return this.enrollmentPaymentModel.listPaymentEvents();
  };

  public getPayroll = async (req: Request) => {
    return this.payrollModel.payroll(req.user as any, String(req.query.period || ''));
  };

  public approveSession = async (req: Request) => {
    return this.payrollModel.approveSession(
      req.user as any,
      Validator.integer(req.params.id),
      req.body.approved === true
    );
  };

  public listRates = async () => {
    return this.payrollModel.listRates();
  };

  public updateRate = async (req: Request) => {
    return this.payrollModel.endRate(req.user as any, Validator.integer(req.params.id), req.body);
  };

  public addRate = async (req: Request) => {
    return this.payrollModel.addRate(req.user as any, req.body);
  };

  public addBonus = async (req: Request) => {
    return this.payrollModel.addBonus(req.user as any, req.body);
  };

  public listEmailStatus = async () => {
    return this.systemModel.listEmailStatus();
  };

  public retryEmail = async (req: Request) => {
    return this.systemModel.retryEmail(Validator.integer(req.params.id));
  };

  public listAuditLogs = async () => {
    return this.systemModel.listAuditLogs();
  };

  public listMaintenanceRuns = async () => {
    return this.systemModel.listMaintenanceRuns();
  };
}

export const managerController = new ManagerController(
  dashboardModel,
  accountModel,
  courseModel,
  enrollmentPaymentModel,
  payrollModel,
  systemModel
);
