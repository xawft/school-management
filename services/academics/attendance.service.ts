import { and, asc, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';

import type { AuthenticatedUser } from '@/common/auth/session';
import { assertPermission, PERMISSIONS } from '@/common/guards/permissions';
import { BadRequestError, NotFoundError } from '@/common/errors/api-error';
import { writeAudit } from '@/common/audit/audit';
import { db } from '@/db';
import {
  academicSessions,
  attendanceEntries,
  attendanceSessions,
  classLevels,
  classes,
  enrollments,
  schoolCalendarEvents,
  students,
  terms,
} from '@/db/schema';

const ATTENDANCE_PERMISSIONS = [PERMISSIONS.ATTENDANCE_MANAGE, PERMISSIONS.STUDENTS_READ];

/** Resolve the CURRENT term and validate the class belongs to the term's session. */
async function resolveTermForClass(termId: string, classId: string) {
  const [term] = await db
    .select({
      id: terms.id,
      sessionId: terms.sessionId,
      status: terms.status,
    })
    .from(terms)
    .where(eq(terms.id, termId))
    .limit(1);
  if (!term) throw new NotFoundError('Term');

  const [cls] = await db
    .select({ sessionId: classes.sessionId, isArchived: classes.isArchived })
    .from(classes)
    .where(eq(classes.id, classId))
    .limit(1);
  if (!cls) throw new NotFoundError('Class');
  if (cls.sessionId !== term.sessionId) {
    throw new BadRequestError('The class does not belong to the term\u2019s academic session.');
  }
  return term;
}

export async function listAttendanceSessions(
  auth: AuthenticatedUser,
  query: { classId?: string; termId?: string; dateFrom?: string; dateTo?: string; page?: number; limit?: number; offset?: number },
): Promise<{ items: unknown[]; total: number }> {
  assertPermission(auth, ATTENDANCE_PERMISSIONS);

  const conditions = [];
  if (query.classId) conditions.push(eq(attendanceSessions.classId, query.classId));
  if (query.termId) conditions.push(eq(attendanceSessions.termId, query.termId));
  if (query.dateFrom) conditions.push(gte(attendanceSessions.date, query.dateFrom));
  if (query.dateTo) conditions.push(lte(attendanceSessions.date, query.dateTo));

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const limit = query.limit ?? 20;
  const offset = query.offset ?? 0;

  const items = await db
    .select({
      id: attendanceSessions.id,
      classId: attendanceSessions.classId,
      termId: attendanceSessions.termId,
      date: attendanceSessions.date,
      status: attendanceSessions.status,
      submittedAt: attendanceSessions.submittedAt,
      markedBy: attendanceSessions.markedBy,
    })
    .from(attendanceSessions)
    .where(where)
    .orderBy(desc(attendanceSessions.date))
    .limit(limit)
    .offset(offset);

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(attendanceSessions)
    .where(where);

  return { items, total: count };
}

export async function createAttendanceSession(
  auth: AuthenticatedUser,
  input: { classId: string; termId: string; date: string },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.ATTENDANCE_MANAGE);
  await resolveTermForClass(input.termId, input.classId);

  const [holiday] = await db
    .select({ id: schoolCalendarEvents.id, title: schoolCalendarEvents.title })
    .from(schoolCalendarEvents)
    .where(
      and(
        inArray(schoolCalendarEvents.eventType, ['PUBLIC_HOLIDAY', 'SCHOOL_CLOSURE', 'MID_TERM_BREAK']),
        lte(schoolCalendarEvents.startDate, input.date),
        gte(schoolCalendarEvents.endDate, input.date),
      ),
    )
    .limit(1);
  if (holiday) {
    throw new BadRequestError(
      `No register is expected on \u201C${holiday.title}\u201D (school closure day).`,
    );
  }

  const [existing] = await db
    .select({ id: attendanceSessions.id })
    .from(attendanceSessions)
    .where(and(eq(attendanceSessions.classId, input.classId), eq(attendanceSessions.date, input.date)))
    .limit(1);
  if (existing) {
    throw new BadRequestError('A register for this class on this date already exists.');
  }

  const [created] = await db
    .insert(attendanceSessions)
    .values({
      classId: input.classId,
      termId: input.termId,
      date: input.date,
      markedBy: auth.userId,
      status: 'DRAFT',
    })
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'ATTENDANCE_REGISTER_CREATED',
    entityType: 'attendance_sessions',
    entityId: created!.id,
    newValue: { classId: input.classId, date: input.date },
    ip,
  });

  return created!;
}

export async function getAttendanceSessionOrThrow(sessionId: string) {
  const [row] = await db
    .select({
      id: attendanceSessions.id,
      classId: attendanceSessions.classId,
      termId: attendanceSessions.termId,
      date: attendanceSessions.date,
      status: attendanceSessions.status,
      submittedAt: attendanceSessions.submittedAt,
      markedBy: attendanceSessions.markedBy,
      className: sql<string>`${classLevels.name} || ' ' || ${classes.arm}`,
    })
    .from(attendanceSessions)
    .innerJoin(classes, eq(attendanceSessions.classId, classes.id))
    .innerJoin(classLevels, eq(classes.levelId, classLevels.id))
    .where(eq(attendanceSessions.id, sessionId))
    .limit(1);
  if (!row) throw new NotFoundError('Attendance register');
  return row;
}

export async function getAttendanceSession(auth: AuthenticatedUser, sessionId: string) {
  assertPermission(auth, ATTENDANCE_PERMISSIONS);
  return getAttendanceSessionOrThrow(sessionId);
}

export async function listAttendanceEntries(auth: AuthenticatedUser, sessionId: string) {
  assertPermission(auth, ATTENDANCE_PERMISSIONS);
  await getAttendanceSessionOrThrow(sessionId);

  return db
    .select({
      id: attendanceEntries.id,
      enrollmentId: attendanceEntries.enrollmentId,
      studentId: enrollments.studentId,
      regNo: students.regNo,
      studentName: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
      status: attendanceEntries.status,
      reason: attendanceEntries.reason,
      remarks: attendanceEntries.remarks,
    })
    .from(attendanceEntries)
    .innerJoin(enrollments, eq(attendanceEntries.enrollmentId, enrollments.id))
    .innerJoin(students, eq(enrollments.studentId, students.id))
    .where(eq(attendanceEntries.attendanceSessionId, sessionId))
    .orderBy(asc(students.lastName), asc(students.firstName));
}

/**
 * Save (upsert) entries for the register. Only the teacher who marked the
 * register (or anyone with ATTENDANCE_MANAGE while the register is DRAFT) can
 * edit it. Duplicate entries for the same student are prevented by upsert.
 */
export async function saveAttendanceEntries(
  auth: AuthenticatedUser,
  sessionId: string,
  entries: Array<{ enrollmentId: string; status: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED'; reason?: string; remarks?: string }>,
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.ATTENDANCE_MANAGE);

  const register = await getAttendanceSessionOrThrow(sessionId);
  if (register.status === 'SUBMITTED') {
    throw new BadRequestError('This register has been submitted and can no longer be edited.');
  }

  if (entries.length === 0) throw new BadRequestError('No attendance entries were provided.');

  const enrollmentIds = entries.map((e) => e.enrollmentId);
  const validEnrollments = await db
    .select({ id: enrollments.id, classId: enrollments.classId })
    .from(enrollments)
    .where(inArray(enrollments.id, enrollmentIds));

  const byId = new Map(validEnrollments.map((e) => [e.id, e]));
  for (const entry of entries) {
    const enrollment = byId.get(entry.enrollmentId);
    if (!enrollment) {
      throw new BadRequestError('One of the students is not enrolled in any class.');
    }
    if (enrollment.classId !== register.classId) {
      throw new BadRequestError('One of the students is not enrolled in this class.');
    }
  }

  await db.transaction(async (tx) => {
    for (const entry of entries) {
      await tx
        .insert(attendanceEntries)
        .values({
          attendanceSessionId: sessionId,
          enrollmentId: entry.enrollmentId,
          status: entry.status,
          reason: entry.reason,
          remarks: entry.remarks,
          updatedBy: auth.userId,
        })
        .onConflictDoUpdate({
          target: [attendanceEntries.attendanceSessionId, attendanceEntries.enrollmentId],
          set: {
            status: entry.status,
            reason: entry.reason,
            remarks: entry.remarks,
            updatedBy: auth.userId,
            updatedAt: new Date(),
          },
        });
    }

    await tx
      .update(attendanceSessions)
      .set({ markedBy: auth.userId, updatedAt: new Date() })
      .where(eq(attendanceSessions.id, sessionId));
  });

  await writeAudit({
    actorId: auth.userId,
    action: 'ATTENDANCE_ENTRIES_SAVED',
    entityType: 'attendance_sessions',
    entityId: sessionId,
    newValue: { count: entries.length },
    ip,
  });

  return getAttendanceSessionOrThrow(sessionId);
}

export async function submitAttendanceSession(
  auth: AuthenticatedUser,
  sessionId: string,
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.ATTENDANCE_MANAGE);
  await getAttendanceSessionOrThrow(sessionId);

  const [updated] = await db
    .update(attendanceSessions)
    .set({ status: 'SUBMITTED', submittedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(attendanceSessions.id, sessionId), eq(attendanceSessions.status, 'DRAFT')))
    .returning();
  if (!updated) throw new BadRequestError('Register is not in DRAFT state.');

  await writeAudit({
    actorId: auth.userId,
    action: 'ATTENDANCE_REGISTER_SUBMITTED',
    entityType: 'attendance_sessions',
    entityId: sessionId,
    ip,
  });

  return updated;
}

/** Reopen a submitted register for correction (audited). */
export async function reopenAttendanceSession(
  auth: AuthenticatedUser,
  sessionId: string,
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.ATTENDANCE_MANAGE);
  await getAttendanceSessionOrThrow(sessionId);

  const [updated] = await db
    .update(attendanceSessions)
    .set({ status: 'DRAFT', submittedAt: null, updatedAt: new Date() })
    .where(and(eq(attendanceSessions.id, sessionId), eq(attendanceSessions.status, 'SUBMITTED')))
    .returning();
  if (!updated) throw new BadRequestError('Only submitted registers can be reopened.');

  await writeAudit({
    actorId: auth.userId,
    action: 'ATTENDANCE_REGISTER_REOPENED',
    entityType: 'attendance_sessions',
    entityId: sessionId,
    ip,
  });

  return updated;
}

export async function listClassAttendance(auth: AuthenticatedUser, classId: string) {
  assertPermission(auth, ATTENDANCE_PERMISSIONS);
  return listAttendanceSessions(auth, { classId, limit: 200 });
}

export async function listStudentAttendance(auth: AuthenticatedUser, studentId: string) {
  assertPermission(auth, ATTENDANCE_PERMISSIONS);

  return db
    .select({
      id: attendanceSessions.id,
      date: attendanceSessions.date,
      status: attendanceEntries.status,
      reason: attendanceEntries.reason,
      className: sql<string>`${classLevels.name} || ' ' || ${classes.arm}`,
      sessionId: attendanceSessions.id,
    })
    .from(attendanceEntries)
    .innerJoin(attendanceSessions, eq(attendanceEntries.attendanceSessionId, attendanceSessions.id))
    .innerJoin(enrollments, eq(attendanceEntries.enrollmentId, enrollments.id))
    .innerJoin(classes, eq(attendanceSessions.classId, classes.id))
    .innerJoin(classLevels, eq(classes.levelId, classLevels.id))
    .where(eq(enrollments.studentId, studentId))
    .orderBy(desc(attendanceSessions.date))
    .limit(200);
}

export async function getStudentAttendanceSummary(auth: AuthenticatedUser, studentId: string) {
  assertPermission(auth, ATTENDANCE_PERMISSIONS);

  const rows = await db
    .select({
      status: attendanceEntries.status,
      count: sql<number>`count(*)::int`,
    })
    .from(attendanceEntries)
    .innerJoin(enrollments, eq(attendanceEntries.enrollmentId, enrollments.id))
    .where(eq(enrollments.studentId, studentId))
    .groupBy(attendanceEntries.status);

  const summary = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0, total: 0 };
  for (const row of rows) {
    summary[row.status] = row.count;
    summary.total += row.count;
  }
  return summary;
}

export async function getClassAttendanceSummary(auth: AuthenticatedUser, classId: string) {
  assertPermission(auth, ATTENDANCE_PERMISSIONS);

  const [presentRow] = await db
    .select({
      PRESENT: sql<number>`count(*) filter (where ${attendanceEntries.status} = 'PRESENT')::int`,
      ABSENT: sql<number>`count(*) filter (where ${attendanceEntries.status} = 'ABSENT')::int`,
      LATE: sql<number>`count(*) filter (where ${attendanceEntries.status} = 'LATE')::int`,
      EXCUSED: sql<number>`count(*) filter (where ${attendanceEntries.status} = 'EXCUSED')::int`,
      registers: sql<number>`count(distinct ${attendanceSessions.id})::int`,
    })
    .from(attendanceEntries)
    .innerJoin(attendanceSessions, eq(attendanceEntries.attendanceSessionId, attendanceSessions.id))
    .where(eq(attendanceSessions.classId, classId));

  return (
    presentRow ?? { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0, registers: 0 }
  );
}
