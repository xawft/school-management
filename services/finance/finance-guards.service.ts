import 'server-only';

import { and, eq, sql } from 'drizzle-orm';

import { ForbiddenError, NotFoundError } from '@/common/errors/api-error';
import type { AuthenticatedUser } from '@/common/auth/session';
import { PERMISSIONS } from '@/common/guards/permissions';
import { db } from '@/db';
import { classTeacherAssignments, enrollments } from '@/db/schema';

/**
 * Financial visibility follows permissions, not designations:
 * - read_all holders see any student.
 * - read_assigned_class holders only see students in classes they are the
 *   active class teacher for.
 * Everyone else is denied.
 */
export async function assertStudentFinancialsVisible(auth: AuthenticatedUser, studentId: string) {
  if (auth.permissions.includes(PERMISSIONS.STUDENTS_FINANCES_READ_ALL)) return;

  if (auth.permissions.includes(PERMISSIONS.STUDENTS_FINANCES_READ_ASSIGNED)) {
    const [row] = await db
      .select({ id: enrollments.id })
      .from(enrollments)
      .innerJoin(
        classTeacherAssignments,
        and(
          eq(classTeacherAssignments.classId, enrollments.classId),
          sql`${classTeacherAssignments.endDate} IS NULL`,
        ),
      )
      .innerJoin(sql`staff s`, sql`s.id = ${classTeacherAssignments.staffId} and s.user_id = ${auth.userId}`)
      .where(eq(enrollments.studentId, studentId))
      .limit(1);

    if (row) return;
  }

  throw new ForbiddenError('You do not have permission to view this student\u2019s financial information.');
}

/** Returns the class ids the acting staff member is an active class teacher for. */
export async function assignedClassIdsForUser(userId: string): Promise<string[]> {
  const rows = await db
    .select({ classId: classTeacherAssignments.classId })
    .from(classTeacherAssignments)
    .innerJoin(sql`staff s`, sql`s.id = ${classTeacherAssignments.staffId}`)
    .where(and(sql`s.user_id = ${userId}`, sql`${classTeacherAssignments.endDate} IS NULL`));
  return rows.map((r) => r.classId);
}
