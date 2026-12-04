export type UserRole = 'STUDENT' | 'TEACHER' | 'MANAGER';

export type AccountStatus = 'ACTIVE' | 'LOCKED' | 'PENDING_VERIFICATION' | 'PENDING_APPROVAL';

export type ClassFormat = 'GROUP' | 'INDIVIDUAL' | 'SC';

export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface SessionUser {
  account_id: number;
  full_name: string;
  email: string;
  role: UserRole;
  student_id?: number | null;
  teacher_id?: number | null;
  csrf_token: string;
}

export interface AccountRecord {
  account_id: number;
  full_name: string;
  email: string;
  role: UserRole;
  status: AccountStatus;
  teacher_id?: number | null;
  student_id?: number | null;
}

export interface CourseRecord {
  course_id: number;
  name: string;
  program: 'IELTS' | 'SAT';
  level?: string | null;
  description?: string | null;
  target_min?: number | null;
  target_max?: number | null;
  status: string;
  created_by?: number | null;
  version?: string;
}

export interface ClassGroupRecord {
  class_id: number;
  course_id: number;
  code: string;
  format: ClassFormat;
  starts_at: string | Date;
  ends_at: string | Date;
  tuition_amount: number;
  currency: string;
  status: string;
}

export interface EnrollmentRecord {
  enrollment_id: number;
  student_id: number;
  class_id: number;
  status: string;
  payment_status: string;
  approved: boolean | number;
  approved_by?: number | null;
  fee_snapshot: number;
  requested_at: string | Date;
  success_at?: string | Date | null;
}

export interface TuitionPaymentRecord {
  payment_id: number;
  enrollment_id: number;
  reference: string;
  amount: number;
  status: string;
  provider: string;
  provider_transaction_id?: string | null;
  confirmed_by?: number | null;
  created_at: string | Date;
  paid_at?: string | Date | null;
}

export interface FileAssetRecord {
  file_id: number;
  storage_key: string;
  original_name: string;
  mime_type: string;
  byte_size: number;
  uploaded_by: number;
  created_at: string | Date;
}

export interface ScheduleEventRecord {
  event_id: number;
  owner_id: number;
  class_id?: number | null;
  assignment_id?: number | null;
  title: string;
  details?: string | null;
  event_type: string;
  starts_at: string | Date;
  ends_at: string | Date;
  reminder_at?: string | Date | null;
  reminder_queued: boolean | number;
  version?: string;
}

export interface TeachingSessionRecord {
  session_id: number;
  event_id: number;
  class_id: number;
  teacher_id: number;
  duration_minutes?: number | null;
  recorded_at?: string | Date | null;
  approval_status: ApprovalStatus;
  approved_by?: number | null;
  hourly_rate?: number | null;
}

export interface PracticeTestRecord {
  test_id: number;
  class_id: number;
  title: string;
  program: 'IELTS' | 'SAT';
  description?: string | null;
  duration_minutes: number;
  status: string;
  created_by: number;
}

export interface PeriodBounds {
  start: Date;
  end: Date;
}

export interface DbPoolConfig {
  min: number;
  max: number;
  idleTimeoutMillis: number;
}

export interface DbOptionsConfig {
  trustedConnection: boolean;
  encrypt: boolean;
  trustServerCertificate: boolean;
  useUTC: boolean;
}

export interface DbConnectionConfig {
  server: string;
  port: number;
  database: string;
  user?: string;
  password?: string;
  pool: DbPoolConfig;
  options: DbOptionsConfig;
  connectionString?: string;
}
