import 'server-only';

import { and, count, eq, isNull, sql } from 'drizzle-orm';

import { db } from '@/db';
import {
  academicSessions,
  classTeacherAssignments,
  enrollments,
  invoices,
  notifications,
  staff,
  students,
  terms,
} from '@/db/schema';
import { requireAuth } from '@/common/auth/session';

async function currentSession() {
  const rows = await db
    .select()
    .from(academicSessions)
    .where(eq(academicSessions.isCurrent, true))
    .limit(1);
  return rows[0] ?? null;
}

async function currentTerm() {
  const rows = await db.select().from(terms).where(eq(terms.status, 'CURRENT')).limit(1);
  return rows[0] ?? null;
}

async function staffProfileFor(userId: string) {
  const rows = await db.select().from(staff).where(eq(staff.userId, userId)).limit(1);
  return rows[0] ?? null;
}

export async function getPrincipalDashboard() {
  await requireAuth();
  const session = await currentSession();
  const term = await currentTerm();

  const [studentCount] = await db
    .select({ value: count() })
    .from(students)
    .where(eq(students.status, 'ACTIVE'));

  const [staffCount] = await db
    .select({ value: count() })
    .from(staff)
    .where(eq(staff.status, 'ACTIVE'));

  const [enrollmentCount] = session
    ? await db
        .select({ value: count() })
        .from(enrollments)
        .where(and(eq(enrollments.sessionId, session.id), eq(enrollments.status, 'ACTIVE')))
    : [{ value: 0 }];

  const unreadForUser = await db
    .select({ value: count() })
    .from(notifications)
    .where(and(eq(notifications.userId, (await requireAuth()).userId), isNull(notifications.readAt)));

  return {
    session: session ? { id: session.id, name: session.name } : null,
    term: term ? { id: term.id, name: term.name, number: term.number } : null,
    counts: {
      students: studentCount?.value ?? 0,
      staff: staffCount?.value ?? 0,
      activeEnrollments: enrollmentCount?.value ?? 0,
    },
    unreadNotifications: unreadForUser[0]?.value ?? 0,
  };
}

export async function getBursarDashboard() {
  await requireAuth();
  const term = await currentTerm();

  const invoiceStats = term
    ? await db
        .select({ status: invoices.status, total: count() })
        .from(invoices)
        .where(eq(invoices.termId, term.id))
        .groupBy(invoices.status)
    : [];

  const byStatus = invoiceStats.map((row) => ({
    status: row.status,
    count: Number(row.total),
  }));

  return {
    term: term ? { id: term.id, name: term.name } : null,
    invoices: {
      unpaid: byStatus.find((s) => s.status === 'UNPAID')?.count ?? 0,
      partPaid: byStatus.find((s) => s.status === 'PART_PAID')?.count ?? 0,
      paid: byStatus.find((s) => s.status === 'PAID')?.count ?? 0,
      byStatus,
    },
  };
}

export async function getTeacherDashboard() {
  const auth = await requireAuth();
  const profile = await staffProfileFor(auth.userId);
  const session = await currentSession();

  if (!profile || !session) {
    return { assignedClasses: [], session: session ? { id: session.id, name: session.name } : null };
  }

  const assignedClasses = await db
    .select({
      assignmentId: classTeacherAssignments.id,
      classId: classTeacherAssignments.classId,
      isPrimary: classTeacherAssignments.isPrimary,
    })
    .from(classTeacherAssignments)
    .where(
      and(
        eq(classTeacherAssignments.staffId, profile.id),
        sql`${classTeacherAssignments.endDate} IS NULL`,
      ),
    );

  return {
    session: { id: session.id, name: session.name },
    assignedClasses,
  };
}

export async function getParentDashboard() {
  const auth = await requireAuth();

  const children = await db
    .select({
      studentId: students.id,
      firstName: students.firstName,
      lastName: students.lastName,
      regNo: students.regNo,
    })
    .from(sql`student_guardians`)
    .innerJoin(sql`parents`, sql`parents.id = student_guardians.parent_id`)
    .innerJoin(sql`students`, sql`students.id = student_guardians.student_id`)
    .where(sql`parents.user_id = ${auth.userId}`);

  const unread = await db
    .select({ value: count() })
    .from(notifications)
    .where(and(eq(notifications.userId, auth.userId), isNull(notifications.readAt)));

  return {
    children,
    unreadNotifications: unread[0]?.value ?? 0,
  };
}

export async function getStudentDashboard() {
  const auth = await requireAuth();

  const rows = await db.select().from(students).where(eq(students.userId, auth.userId)).limit(1);
  const student = rows[0] ?? null;

  if (!student) {
    return { profile: null, enrollment: null };
  }

  const activeEnrollment = await db
    .select()
    .from(enrollments)
    .where(and(eq(enrollments.studentId, student.id), eq(enrollments.status, 'ACTIVE')))
    .limit(1);

  return {
    profile: {
      id: student.id,
      firstName: student.firstName,
      lastName: student.lastName,
      regNo: student.regNo,
    },
    enrollment: activeEnrollment[0] ?? null,
  };
}

export async function getStaffDashboard() {
  const auth = await requireAuth();
  const profile = await staffProfileFor(auth.userId);

  const unread = await db
    .select({ value: count() })
    .from(notifications)
    .where(and(eq(notifications.userId, auth.userId), isNull(notifications.readAt)));

  return {
    isStaff: Boolean(profile),
    unreadNotifications: unread[0]?.value ?? 0,
  };
}
