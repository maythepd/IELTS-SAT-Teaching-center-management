import { query, transaction, close } from '../src/database/db_connection.ts';
import { passwordHash } from '../src/utils/security.ts';

const marker = 'MINI_DEMO_SEED_V1';
const reference = 'PAYD00D00000001';

async function seedSmall(): Promise<void> {
  const password = process.env.DEMO_PASSWORD;
  if (process.env.NODE_ENV === 'production') throw new Error('Chỉ chạy seed này trên môi trường demo/development.');
  if (!password || password.length < 6) throw new Error('Cần đặt DEMO_PASSWORD ít nhất 6 ký tự.');

  await transaction(async tx => {
    const previous = await query('SELECT audit_id FROM audit_log WITH(UPDLOCK,HOLDLOCK) WHERE action=@marker', { marker }, tx);
    if (previous.length) {
      console.log('Bộ MINI DEMO đã tồn tại; giữ nguyên dữ liệu và trạng thái đã test.');
      return;
    }
    const collisions = await query(`SELECT account_id FROM account WHERE email IN
      ('mini.manager@example.test','mini.teacher@example.test','mini.student1@example.test','mini.student2@example.test')`, {}, tx);
    if (collisions.length) throw new Error('Có email MINI DEMO trùng nhưng không có marker. Dừng để không ghi đè dữ liệu.');
    if ((await query("SELECT payment_id FROM tuition_payment WHERE reference=@reference", { reference }, tx)).length) {
      throw new Error('Mã thanh toán demo đã được sử dụng. Không ghi đè giao dịch hiện có.');
    }

    const accounts: Record<string, number> = {};
    const users = [
      ['manager', 'MANAGER', 'DEMO MINI - Quản lý', 'mini.manager@example.test'],
      ['teacher', 'TEACHER', 'DEMO MINI - Giáo viên', 'mini.teacher@example.test'],
      ['student1', 'STUDENT', 'DEMO MINI - Học viên 1', 'mini.student1@example.test'],
      ['student2', 'STUDENT', 'DEMO MINI - Học viên 2', 'mini.student2@example.test']
    ];
    for (const [key, role, name, email] of users) {
      const [a] = await query(`INSERT account(email,full_name,password_hash,role,status,email_verified_at)
        OUTPUT INSERTED.account_id VALUES(@email,@name,@password,@role,'ACTIVE',SYSUTCDATETIME())`,
        { email, name, password: passwordHash(password), role }, tx);
      accounts[key] = a.account_id;
    }
    const [teacher] = await query('INSERT teacher(account_id) OUTPUT INSERTED.teacher_id VALUES(@id)', { id: accounts.teacher }, tx);
    const students: Record<string, number> = {};
    for (const key of ['student1', 'student2']) {
      const [s] = await query('INSERT student(account_id) OUTPUT INSERTED.student_id VALUES(@id)', { id: accounts[key] }, tx);
      students[key] = s.student_id;
    }

    const courseIds: number[] = [];
    for (const c of [
      { name: '[MINI DEMO] IELTS Foundation', program: 'IELTS', level: 'Foundation', min: 5, max: 6.5 },
      { name: '[MINI DEMO] SAT Math', program: 'SAT', level: 'Basic', min: 1000, max: 1300 }
    ]) {
      const [row] = await query(`INSERT course(name,program,level,description,target_min,target_max,created_by)
        OUTPUT INSERTED.course_id VALUES(@name,@program,@level,N'Dữ liệu giả để thử ứng dụng. Không phải khóa học thật.',@min,@max,@owner)`,
        { ...c, owner: accounts.manager }, tx);
      courseIds.push(row.course_id);
    }
    const classIds: number[] = [];
    for (const c of [
      { course: courseIds[0], code: 'MINI-DEMO-IELTS-01', startDays: -7, fee: 2000000 },
      { course: courseIds[1], code: 'MINI-DEMO-SAT-01', startDays: 7, fee: 1500000 }
    ]) {
      const [row] = await query(`INSERT class_group(course_id,code,format,starts_at,ends_at,tuition_amount)
        OUTPUT INSERTED.class_id VALUES(@course,@code,'GROUP',DATEADD(day,@startDays,SYSUTCDATETIME()),DATEADD(day,60,SYSUTCDATETIME()),@fee)`, c, tx);
      classIds.push(row.class_id);
      await query('INSERT class_teacher(class_id,teacher_id) VALUES(@class,@teacher)', { class: row.class_id, teacher: teacher.teacher_id }, tx);
    }

    // This fixture grants access for calendar/teaching tests. It is not a bank receipt.
    await query(`INSERT enrollment(student_id,class_id,status,payment_status,approved,approved_by,fee_snapshot,success_at)
      VALUES(@student,@class,'SUCCESS','PAID',1,@manager,2000000,SYSUTCDATETIME())`,
      { student: students.student1, class: classIds[0], manager: accounts.manager }, tx);
    await query(`INSERT audit_log(actor_id,action,entity_type,entity_id,summary)
      VALUES(@actor,'MINI_DEMO_ACCESS','class',@class,N'Quyền học tập giả để xem lịch và điểm danh; không có giao dịch tiền thật.')`,
      { actor: accounts.manager, class: classIds[0] }, tx);

    const [pending] = await query(`INSERT enrollment(student_id,class_id,status,payment_status,approved,fee_snapshot)
      OUTPUT INSERTED.enrollment_id VALUES(@student,@class,'PENDING_PAYMENT','UNPAID',0,1500000)`,
      { student: students.student1, class: classIds[1] }, tx);
    await query(`INSERT tuition_payment(enrollment_id,reference,amount,status,provider)
      VALUES(@enrollment,@reference,1500000,'PENDING','BANK_TRANSFER')`,
      { enrollment: pending.enrollment_id, reference }, tx);
    // Student 2 intentionally has no enrollment: test Manager creating the request.

    for (const e of [
      { class: classIds[0], title: '[MINI DEMO] IELTS - buổi điểm danh', day: 0, hour: -2 },
      { class: classIds[1], title: '[MINI DEMO] SAT - buổi đầu', day: 8, hour: 0 }
    ]) {
      const [event] = await query(`INSERT schedule_event(owner_id,class_id,title,event_type,starts_at,ends_at,details)
        OUTPUT INSERTED.event_id VALUES(@owner,@class,@title,'LESSON',
          DATEADD(hour,@hour,DATEADD(day,@day,SYSUTCDATETIME())),
          DATEADD(hour,@hour+1,DATEADD(day,@day,SYSUTCDATETIME())),N'Lịch giả, thời gian tương đối theo lúc seed.')`,
        { ...e, owner: accounts.teacher }, tx);
      await query('INSERT teaching_session(event_id,class_id,teacher_id) VALUES(@event,@class,@teacher)',
        { event: event.event_id, class: e.class, teacher: teacher.teacher_id }, tx);
    }
    await query("INSERT teacher_rate(teacher_id,class_format,hourly_rate,valid_from) VALUES(@teacher,'GROUP',200000,CAST(DATEADD(day,-30,SYSUTCDATETIME()) AS DATE))",
      { teacher: teacher.teacher_id }, tx);
    await query(`INSERT audit_log(actor_id,action,entity_type,entity_id,summary)
      VALUES(@actor,@marker,'class',@class,N'Bộ MINI DEMO: 4 tài khoản, 2 course, 2 class, 2 lịch, 1 payment pending. Không có tiền thật.')`,
      { actor: accounts.manager, marker, class: classIds[1] }, tx);
  });

  const accounts = await query(`SELECT a.account_id,a.email,a.role,s.student_id,t.teacher_id
    FROM account a LEFT JOIN student s ON s.account_id=a.account_id LEFT JOIN teacher t ON t.account_id=a.account_id
    WHERE a.email IN ('mini.manager@example.test','mini.teacher@example.test','mini.student1@example.test','mini.student2@example.test') ORDER BY a.email`);
  const classes = await query("SELECT class_id,code,tuition_amount,starts_at,ends_at FROM class_group WHERE code IN ('MINI-DEMO-IELTS-01','MINI-DEMO-SAT-01') ORDER BY code");
  console.log(JSON.stringify({ accounts, classes, pending_reference: reference, password: 'Dùng DEMO_PASSWORD; không in mật khẩu.' }, null, 2));
}

try {
  await seedSmall();
} catch (error) {
  console.error('Mini seed stopped:', error.message);
  process.exitCode = 1;
} finally {
  await close();
}
