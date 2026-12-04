import { query } from '../database/db_connection.ts';
import { BusinessRules } from '../utils/rules.ts';
import { CourseModel, courseModel } from './CourseModel.ts';
import { ScheduleSessionModel, scheduleSessionModel } from './ScheduleSessionModel.ts';
import { PayrollModel, payrollModel } from './PayrollModel.ts';
import type { SessionUser } from '../types/domain.ts';

export class DashboardModel {
  private readonly courseModel: CourseModel;
  private readonly scheduleModel: ScheduleSessionModel;
  private readonly payrollModel: PayrollModel;

  constructor(
    courses: CourseModel = courseModel,
    schedules: ScheduleSessionModel = scheduleSessionModel,
    payroll: PayrollModel = payrollModel
  ) {
    this.courseModel = courses;
    this.scheduleModel = schedules;
    this.payrollModel = payroll;
  }

  public async getTeacherDashboard(user: SessionUser, requestedPeriod: string = ''): Promise<Record<string, any>> {
    const period =
      requestedPeriod ||
      new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).slice(0, 7);
    const income = await this.payrollModel.payroll(user, period);
    const recorded = income.sessions.filter((s: any) => s.approval_status !== 'REJECTED');
    const missingRate = recorded.some((s: any) => s.amount == null);
    const params = { manager: user.role === 'MANAGER', teacher: user.teacher_id || null };
    const ungraded = await query(
      `SELECT TOP 50 s.submission_id,a.assignment_id,a.title,ac.full_name,COUNT(*) OVER() total
    FROM assignment_submission s JOIN assignment a ON a.assignment_id=s.assignment_id JOIN student st ON st.student_id=s.student_id JOIN account ac ON ac.account_id=st.account_id
    WHERE s.status='SUBMITTED' AND (@manager=1 OR EXISTS(SELECT 1 FROM class_teacher ct WHERE ct.class_id=a.class_id AND ct.teacher_id=@teacher)) ORDER BY s.submitted_at`,
      params
    );
    const missingFeedback = await query(
      `SELECT TOP 50 s.session_id,att.student_id,ac.full_name,e.title,e.starts_at,COUNT(*) OVER() total
    FROM teaching_session s JOIN schedule_event e ON e.event_id=s.event_id JOIN attendance att ON att.session_id=s.session_id
    JOIN student st ON st.student_id=att.student_id JOIN account ac ON ac.account_id=st.account_id
    WHERE s.recorded_at IS NOT NULL AND (@manager=1 OR s.teacher_id=@teacher)
    AND NOT EXISTS(SELECT 1 FROM post_class_report r WHERE r.session_id=s.session_id AND r.student_id=att.student_id) ORDER BY e.starts_at`,
      params
    );
    return {
      classes: await this.courseModel.listClasses(user),
      events: await this.scheduleModel.events(user, {
        from: new Date().toISOString(),
        to: new Date(Date.now() + 30 * 86400000).toISOString()
      }),
      ungraded: ungraded[0]?.total || 0,
      pending_submissions: ungraded,
      missing_feedback: missingFeedback,
      missing_feedback_count: missingFeedback[0]?.total || 0,
      period,
      teaching_hours: recorded.reduce((sum: number, s: any) => sum + Number(s.duration_minutes), 0) / 60,
      estimated_income: missingRate
        ? null
        : recorded.reduce((sum: number, s: any) => sum + Number(s.amount), 0) +
          income.bonus.filter((b: any) => b.approved).reduce((sum: number, b: any) => sum + Number(b.amount), 0),
      missing_rate: missingRate
    };
  }

  public async getManagerDashboard(requestedPeriod: string = ''): Promise<Record<string, any>> {
    const period =
      requestedPeriod ||
      new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).slice(0, 7);
    const { start, end } = BusinessRules.periodBounds(period);
    const [students] = await query('SELECT COUNT(*) AS total FROM student');
    const [teachers] = await query('SELECT COUNT(*) AS total FROM teacher');
    const [classes] = await query("SELECT COUNT(*) AS total FROM class_group WHERE status='OPEN'");
    const [revenue] = await query(
      "SELECT ISNULL(SUM(amount), 0) AS total FROM tuition_payment WHERE status='SUCCESS' AND paid_at>=@start AND paid_at<@end",
      { start, end }
    );
    const [allTimeRevenue] = await query(
      "SELECT ISNULL(SUM(amount), 0) AS total FROM tuition_payment WHERE status='SUCCESS'"
    );
    const pendingEnrollments = await query(`
      SELECT TOP 15 e.enrollment_id, e.status, e.payment_status, e.approved, e.fee_snapshot, e.requested_at,
             g.code AS class_code, a.full_name AS student_name, a.email
      FROM enrollment e
      JOIN class_group g ON g.class_id=e.class_id
      JOIN student s ON s.student_id=e.student_id
      JOIN account a ON a.account_id=s.account_id
      WHERE e.approved = 0 OR e.payment_status != 'PAID'
      ORDER BY e.requested_at DESC
    `);
    const pendingSessions = await query(`
      SELECT TOP 15 s.session_id, s.duration_minutes, s.recorded_at, s.approval_status, s.hourly_rate,
             e.title, e.starts_at, g.code AS class_code, a.full_name AS teacher_name
      FROM teaching_session s
      JOIN schedule_event e ON e.event_id=s.event_id
      JOIN class_group g ON g.class_id=s.class_id
      JOIN teacher t ON t.teacher_id=s.teacher_id
      JOIN account a ON a.account_id=t.account_id
      WHERE s.recorded_at IS NOT NULL AND s.approval_status = 'PENDING'
      ORDER BY e.starts_at DESC
    `);
    const upcomingEvents = await query(`
      SELECT TOP 15 e.event_id, e.title, e.event_type, e.starts_at, e.ends_at,
             g.code AS class_code, a.full_name AS teacher_name
      FROM schedule_event e
      LEFT JOIN class_group g ON g.class_id=e.class_id
      LEFT JOIN teaching_session s ON s.event_id=e.event_id
      LEFT JOIN teacher t ON t.teacher_id=s.teacher_id
      LEFT JOIN account a ON a.account_id=t.account_id
      WHERE e.starts_at >= SYSUTCDATETIME() AND e.starts_at <= DATEADD(day, 14, SYSUTCDATETIME())
      ORDER BY e.starts_at ASC
    `);
    const [failedEmails] = await query(
      "SELECT COUNT(*) AS total FROM email_outbox WHERE status IN ('FAILED', 'RETRY')"
    );
    const [latestBackup] = await query(
      'SELECT TOP 1 run_key, status, details, created_at FROM maintenance_run ORDER BY created_at DESC'
    );
    return {
      period,
      total_students: students?.total || 0,
      total_teachers: teachers?.total || 0,
      active_classes: classes?.total || 0,
      monthly_revenue: Number(revenue?.total || 0),
      all_time_revenue: Number(allTimeRevenue?.total || 0),
      pending_enrollments: pendingEnrollments,
      pending_enrollment_count: pendingEnrollments.length,
      pending_sessions: pendingSessions,
      pending_session_count: pendingSessions.length,
      upcoming_events: upcomingEvents,
      failed_emails_count: failedEmails?.total || 0,
      latest_backup: latestBackup || null
    };
  }
}

export const dashboardModel = new DashboardModel(courseModel, scheduleSessionModel, payrollModel);
