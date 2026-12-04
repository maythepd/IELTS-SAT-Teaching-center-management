import type { Request } from 'express';
import { Validator } from '../utils/errors.ts';
import { DashboardModel, dashboardModel } from '../models/DashboardModel.ts';
import { CourseModel, courseModel } from '../models/CourseModel.ts';
import { LearningModel, learningModel } from '../models/LearningModel.ts';
import { ScheduleSessionModel, scheduleSessionModel } from '../models/ScheduleSessionModel.ts';
import { PayrollModel, payrollModel } from '../models/PayrollModel.ts';
import { PracticeTestModel, practiceTestModel } from '../models/PracticeTestModel.ts';

export class TeacherController {
  private readonly dashboardModel: DashboardModel;
  private readonly courseModel: CourseModel;
  private readonly learningModel: LearningModel;
  private readonly scheduleModel: ScheduleSessionModel;
  private readonly payrollModel: PayrollModel;
  private readonly testModel: PracticeTestModel;

  constructor(
    dashboards: DashboardModel = dashboardModel,
    courses: CourseModel = courseModel,
    learning: LearningModel = learningModel,
    schedules: ScheduleSessionModel = scheduleSessionModel,
    payroll: PayrollModel = payrollModel,
    tests: PracticeTestModel = practiceTestModel
  ) {
    this.dashboardModel = dashboards;
    this.courseModel = courses;
    this.learningModel = learning;
    this.scheduleModel = schedules;
    this.payrollModel = payroll;
    this.testModel = tests;
  }

  public getDashboard = async (req: Request) => {
    return this.dashboardModel.getTeacherDashboard(req.user as any, String(req.query.period || ''));
  };

  public listClasses = async (req: Request) => {
    return this.courseModel.listClasses(req.user as any);
  };

  public getClassDetail = async (req: Request) => {
    return this.courseModel.classDetail(req.user as any, Validator.integer(req.params.id));
  };

  public listCourses = async (req: Request) => {
    return this.courseModel.listCourses(req.user as any, req.query.keyword);
  };

  public getCourseDetail = async (req: Request) => {
    return this.courseModel.courseDetail(Validator.integer(req.params.id));
  };

  public listMaterials = async (req: Request) => {
    return this.learningModel.materials(req.user as any, Validator.integer(req.params.id));
  };

  public createMaterial = async (req: Request) => {
    return this.learningModel.saveMaterial(req.user as any, Validator.integer(req.params.id), req.body);
  };

  public updateMaterial = async (req: Request) => {
    return this.learningModel.saveMaterial(
      req.user as any,
      Validator.integer(req.params.classId),
      req.body,
      Validator.integer(req.params.id)
    );
  };

  public listAssignments = async (req: Request) => {
    return this.learningModel.assignments(req.user as any, Validator.integer(req.params.id));
  };

  public createAssignment = async (req: Request) => {
    return this.learningModel.saveAssignment(req.user as any, Validator.integer(req.params.id), req.body);
  };

  public updateAssignment = async (req: Request) => {
    return this.learningModel.saveAssignment(
      req.user as any,
      Validator.integer(req.params.classId),
      req.body,
      Validator.integer(req.params.id)
    );
  };

  public listSubmissions = async (req: Request) => {
    return this.learningModel.submissions(req.user as any, Validator.integer(req.params.id));
  };

  public getSubmission = async (req: Request) => {
    return this.learningModel.submission(req.user as any, Validator.integer(req.params.id));
  };

  public gradeSubmission = async (req: Request) => {
    return this.learningModel.grade(req.user as any, Validator.integer(req.params.id), req.body);
  };

  public getStudentProgress = async (req: Request) => {
    return this.learningModel.progress(req.user as any, Validator.integer(req.params.id), req.query);
  };

  public getStudentAssessment = async (req: Request) => {
    return this.learningModel.assessmentDetail(
      req.user as any,
      Validator.integer(req.params.id),
      Validator.integer(req.params.score)
    );
  };

  public setStudentTarget = async (req: Request) => {
    return this.learningModel.setTarget(req.user as any, Validator.integer(req.params.id), req.body);
  };

  public listEvents = async (req: Request) => {
    return this.scheduleModel.events(req.user as any, req.query);
  };

  public createEvent = async (req: Request) => {
    return this.scheduleModel.saveEvent(req.user as any, req.body);
  };

  public updateEvent = async (req: Request) => {
    return this.scheduleModel.saveEvent(req.user as any, req.body, Validator.integer(req.params.id));
  };

  public getSession = async (req: Request) => {
    return this.scheduleModel.session(req.user as any, Validator.integer(req.params.id));
  };

  public recordSession = async (req: Request) => {
    return this.scheduleModel.recordSession(req.user as any, Validator.integer(req.params.id), req.body);
  };

  public getReport = async (req: Request) => {
    return this.scheduleModel.report(
      req.user as any,
      Validator.integer(req.params.id),
      Validator.integer(req.params.student)
    );
  };

  public saveReport = async (req: Request) => {
    return this.scheduleModel.report(
      req.user as any,
      Validator.integer(req.params.id),
      Validator.integer(req.params.student),
      req.body
    );
  };

  public getIncome = async (req: Request) => {
    return this.payrollModel.payroll(req.user as any, String(req.query.period || ''));
  };

  public listTests = async (req: Request) => {
    return this.testModel.testList(
      req.user as any,
      req.query.class_id ? Validator.integer(req.query.class_id) : null
    );
  };

  public getTestDetail = async (req: Request) => {
    return this.testModel.testDetail(req.user as any, Validator.integer(req.params.id));
  };

  public createTest = async (req: Request) => {
    return this.testModel.saveTest(req.user as any, Validator.integer(req.params.id), req.body);
  };

  public updateTest = async (req: Request) => {
    return this.testModel.saveTest(
      req.user as any,
      Validator.integer(req.params.classId),
      req.body,
      Validator.integer(req.params.id)
    );
  };

  public listTestAttempts = async (req: Request) => {
    return this.testModel.attempts(req.user as any, Validator.integer(req.params.id));
  };

  public getAttempt = async (req: Request) => {
    return this.testModel.attempt(req.user as any, Validator.integer(req.params.id));
  };

  public gradeAttempt = async (req: Request) => {
    return this.testModel.gradeTest(req.user as any, Validator.integer(req.params.id), req.body);
  };
}

export const teacherController = new TeacherController(
  dashboardModel,
  courseModel,
  learningModel,
  scheduleSessionModel,
  payrollModel,
  practiceTestModel
);
