import type { Request } from 'express';
import { Validator } from '../utils/errors.ts';
import { CourseModel, courseModel } from '../models/CourseModel.ts';
import { LearningModel, learningModel } from '../models/LearningModel.ts';
import { EnrollmentPaymentModel, enrollmentPaymentModel } from '../models/EnrollmentPaymentModel.ts';
import { ScheduleSessionModel, scheduleSessionModel } from '../models/ScheduleSessionModel.ts';
import { PracticeTestModel, practiceTestModel } from '../models/PracticeTestModel.ts';

export class StudentController {
  private readonly courseModel: CourseModel;
  private readonly learningModel: LearningModel;
  private readonly enrollmentPaymentModel: EnrollmentPaymentModel;
  private readonly scheduleModel: ScheduleSessionModel;
  private readonly testModel: PracticeTestModel;

  constructor(
    courses: CourseModel = courseModel,
    learning: LearningModel = learningModel,
    payments: EnrollmentPaymentModel = enrollmentPaymentModel,
    schedules: ScheduleSessionModel = scheduleSessionModel,
    tests: PracticeTestModel = practiceTestModel
  ) {
    this.courseModel = courses;
    this.learningModel = learning;
    this.enrollmentPaymentModel = payments;
    this.scheduleModel = schedules;
    this.testModel = tests;
  }

  public listClasses = async (req: Request) => {
    return this.courseModel.listClasses(req.user as any);
  };

  public getClassDetail = async (req: Request) => {
    return this.courseModel.classDetail(req.user as any, Validator.integer(req.params.id));
  };

  public listMaterials = async (req: Request) => {
    return this.learningModel.materials(req.user as any, Validator.integer(req.params.id));
  };

  public listAssignments = async (req: Request) => {
    return this.learningModel.assignments(req.user as any, Validator.integer(req.params.id));
  };

  public getAssignmentDetail = async (req: Request) => {
    return this.learningModel.assignmentDetail(req.user as any, Validator.integer(req.params.id));
  };

  public submitAssignment = async (req: Request) => {
    return this.learningModel.submit(req.user as any, Validator.integer(req.params.id), req.body);
  };

  public listSubmissions = async (req: Request) => {
    return this.learningModel.listStudentSubmissions(req.user?.student_id as number);
  };

  public enroll = async (req: Request) => {
    return this.enrollmentPaymentModel.enroll(req.user as any, Validator.integer(req.body.class_id));
  };

  public listEnrollments = async (req: Request) => {
    return this.enrollmentPaymentModel.listStudentEnrollments(req.user?.student_id as number);
  };

  public getEnrollmentDetail = async (req: Request) => {
    return this.enrollmentPaymentModel.enrollmentDetail(req.user as any, Validator.integer(req.params.id));
  };

  public requestPayment = async (req: Request) => {
    return this.enrollmentPaymentModel.requestPayment(req.user as any, Validator.integer(req.params.id));
  };

  public getProgress = async (req: Request) => {
    return this.learningModel.progress(req.user as any, req.user?.student_id as number, req.query);
  };

  public getAssessmentDetail = async (req: Request) => {
    return this.learningModel.assessmentDetail(
      req.user as any,
      req.user?.student_id as number,
      Validator.integer(req.params.id)
    );
  };

  public listEvents = async (req: Request) => {
    return this.scheduleModel.events(req.user as any, req.query);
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

  public startTest = async (req: Request) => {
    return this.testModel.startTest(req.user as any, Validator.integer(req.params.id));
  };

  public listAttempts = async (req: Request) => {
    return this.testModel.attempts(req.user as any);
  };

  public getAttempt = async (req: Request) => {
    return this.testModel.attempt(req.user as any, Validator.integer(req.params.id));
  };

  public saveAnswers = async (req: Request) => {
    return this.testModel.saveAnswers(req.user as any, Validator.integer(req.params.id), req.body);
  };

  public submitTest = async (req: Request) => {
    return this.testModel.submitTest(req.user as any, Validator.integer(req.params.id));
  };

  public recordViolation = async (req: Request) => {
    return this.testModel.violations(req.user as any, Validator.integer(req.params.id), req.body);
  };
}

export const studentController = new StudentController(
  courseModel,
  learningModel,
  enrollmentPaymentModel,
  scheduleSessionModel,
  practiceTestModel
);
