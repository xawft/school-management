import 'server-only';

import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { writeAudit } from '@/common/audit/audit';
import { BadRequestError, ForbiddenError, NotFoundError } from '@/common/errors/api-error';
import type { AuthenticatedUser } from '@/common/auth/session';
import { assertPermission, PERMISSIONS } from '@/common/guards/permissions';
import { db } from '@/db';
import {
  assessmentComponents,
  classSubjectTeachers,
  classTermResultApprovals,
  classTeacherAssignments,
  classes,
  enrollments,
  gradeBoundaries,
  gradingSchemes,
  resultEntries,
  resultSheets,
  resultSummaries,
  resultUnlockRequests,
  staff,
  students,
  termReports,
  terms,
} from '@/db/schema';

/** True when this user is the active subject teacher for the sheet's class+subject. */
async function isAuthorizedSheetTeacher(userId: string, sheet: { classSubjectTeacherId: string }) {
  const [row] = await db
    .select({ id: classSubjectTeachers.id })
    .from(classSubjectTeachers)
    .innerJoin(staffTable, eq(staffTable.id, classSubjectTeachers.staffId))
    .where(
      and(
        eq(classSubjectTeachers.id, sheet.classSubjectTeacherId),
        eq(staffTable.userId, userId),
        sql`${classSubjectTeachers.endDate} IS NULL`,
      ),
    )
    .limit(1);
  return !!row;
}

const staffTable = alias(staff, 's');

async function getSheetOrThrow(sheetId: string) {
  const [sheet] = await db
    .select({
      id: resultSheets.id,
      termId: resultSheets.termId,
      classId: resultSheets.classId,
      subjectId: resultSheets.subjectId,
      classSubjectTeacherId: resultSheets.classSubjectTeacherId,
      schemeId: resultSheets.schemeId,
      status: resultSheets.status,
      submittedAt: resultSheets.submittedAt,
      publishedAt: resultSheets.publishedAt,
    })
    .from(resultSheets)
    .where(eq(resultSheets.id, sheetId))
    .limit(1);
  if (!sheet) throw new NotFoundError('Result sheet');
  return sheet;
}

export async function listResultSheets(
  auth: AuthenticatedUser,
  query: { termId?: string; classId?: string; status?: string },
) {
  assertPermission(auth, [PERMISSIONS.RESULTS_ENTRY, PERMISSIONS.RESULTS_SUBMIT, PERMISSIONS.RESULTS_APPROVE, PERMISSIONS.STUDENTS_READ]);

  const conditions = [];
  if (query.termId) conditions.push(eq(resultSheets.termId, query.termId));
  if (query.classId) conditions.push(eq(resultSheets.classId, query.classId));
  if (query.status) conditions.push(sql`${resultSheets.status} = ${query.status}`);

  return db
    .select({
      id: resultSheets.id,
      termId: resultSheets.termId,
      classId: resultSheets.classId,
      subjectId: resultSheets.subjectId,
      status: resultSheets.status,
      submittedAt: resultSheets.submittedAt,
      publishedAt: resultSheets.publishedAt,
      className: sql<string>`(select name from class_levels cl where cl.id = c.level_id) || ' ' || ${classes.arm}`,
      subjectName: sql<string>`(select name from subjects s2 where s2.id = ${resultSheets.subjectId})`,
    })
    .from(resultSheets)
    .innerJoin(classesTable, eq(classesTable.id, resultSheets.classId))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(resultSheets.updatedAt));
}

const classesTable = alias(classes, 'c');

/** Only the assigned subject teacher can create a sheet for their class+subject. */
export async function createResultSheet(
  auth: AuthenticatedUser,
  input: { termId: string; classId: string; subjectId: string; schemeId: string },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.RESULTS_ENTRY);

  const [assignment] = await db
    .select({ id: classSubjectTeachers.id })
    .from(classSubjectTeachers)
    .innerJoin(staffTable, eq(staffTable.id, classSubjectTeachers.staffId))
    .where(
      and(
        eq(staffTable.userId, auth.userId),
        eq(classSubjectTeachers.classId, input.classId),
        eq(classSubjectTeachers.subjectId, input.subjectId),
        sql`${classSubjectTeachers.endDate} IS NULL`,
      ),
    )
    .limit(1);

  if (!assignment) {
    throw new ForbiddenError('You are not the assigned subject teacher for this class and subject.');
  }

  const [created] = await db
    .insert(resultSheets)
    .values({
      termId: input.termId,
      classId: input.classId,
      subjectId: input.subjectId,
      classSubjectTeacherId: assignment.id,
      schemeId: input.schemeId,
      status: 'DRAFT',
    })
    .onConflictDoNothing({ target: [resultSheets.termId, resultSheets.classId, resultSheets.subjectId] })
    .returning();

  if (!created) throw new BadRequestError('A result sheet for this class, subject and term already exists.');

  await writeAudit({
    actorId: auth.userId,
    action: 'RESULT_SHEET_CREATED',
    entityType: 'result_sheets',
    entityId: created.id,
    newValue: input,
    ip,
  });

  return created;
}

export async function getResultSheet(auth: AuthenticatedUser, sheetId: string) {
  assertPermission(auth, [PERMISSIONS.RESULTS_ENTRY, PERMISSIONS.RESULTS_SUBMIT, PERMISSIONS.RESULTS_APPROVE, PERMISSIONS.STUDENTS_READ]);
  return getSheetOrThrow(sheetId);
}

export async function listSheetEntries(auth: AuthenticatedUser, sheetId: string) {
  assertPermission(auth, [PERMISSIONS.RESULTS_ENTRY, PERMISSIONS.RESULTS_SUBMIT, PERMISSIONS.RESULTS_APPROVE, PERMISSIONS.STUDENTS_READ]);
  await getSheetOrThrow(sheetId);

  return db
    .select({
      id: resultEntries.id,
      enrollmentId: resultEntries.enrollmentId,
      componentId: resultEntries.componentId,
      componentName: assessmentComponents.name,
      maxScore: assessmentComponents.maxScore,
      score: resultEntries.score,
      isAbsent: resultEntries.isAbsent,
      studentName: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
      regNo: students.regNo,
    })
    .from(resultEntries)
    .innerJoin(enrollments, eq(resultEntries.enrollmentId, enrollments.id))
    .innerJoin(students, eq(enrollments.studentId, students.id))
    .innerJoin(assessmentComponents, eq(resultEntries.componentId, assessmentComponents.id))
    .where(eq(resultEntries.sheetId, sheetId))
    .orderBy(asc(students.lastName), asc(students.firstName), asc(assessmentComponents.position));
}

/** Subject-teacher score entry, validated against each component's max score. */
export async function saveSheetEntries(
  auth: AuthenticatedUser,
  sheetId: string,
  entries: Array<{ enrollmentId: string; componentId: string; score: number | null; isAbsent: boolean }>,
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.RESULTS_ENTRY);

  const sheet = await getSheetOrThrow(sheetId);
  if (sheet.status !== 'DRAFT') {
    throw new BadRequestError('Scores can only be entered while the sheet is in DRAFT.');
  }
  if (!(await isAuthorizedSheetTeacher(auth.userId, sheet))) {
    throw new ForbiddenError('You are not the assigned subject teacher for this sheet.');
  }

  const components = await db
    .select({ id: assessmentComponents.id, maxScore: assessmentComponents.maxScore })
    .from(assessmentComponents)
    .where(eq(assessmentComponents.schemeId, sheet.schemeId));
  const componentById = new Map(components.map((c) => [c.id, c]));

  const enrollmentRows = await db
    .select({ id: enrollments.id, classId: enrollments.classId })
    .from(enrollments)
    .where(inArray(enrollments.id, entries.map((e) => e.enrollmentId)));
  const enrollmentById = new Map(enrollmentRows.map((e) => [e.id, e]));

  for (const entry of entries) {
    const component = componentById.get(entry.componentId);
    if (!component) {
      throw new BadRequestError('One of the scores references an assessment component from a different scheme.');
    }

    if (entry.isAbsent) {
      if (entry.score !== null) {
        throw new BadRequestError('An absent student cannot also have a score.');
      }
    } else if (entry.score !== null && entry.score > component.maxScore) {
      throw new BadRequestError(
        `A score of ${entry.score} exceeds this component\u2019s maximum of ${component.maxScore}.`,
      );
    }

    const enrollment = enrollmentById.get(entry.enrollmentId);
    if (!enrollment || enrollment.classId !== sheet.classId) {
      throw new BadRequestError('One of the entries is for a student not in this class.');
    }
  }

  await db.transaction(async (tx) => {
    for (const entry of entries) {
      await tx
        .insert(resultEntries)
        .values({
          sheetId,
          enrollmentId: entry.enrollmentId,
          componentId: entry.componentId,
          score: entry.isAbsent ? null : entry.score === null ? null : String(entry.score),
          isAbsent: entry.isAbsent,
          enteredBy: auth.userId,
          enteredAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [resultEntries.sheetId, resultEntries.enrollmentId, resultEntries.componentId],
          set: {
            score: entry.isAbsent ? null : entry.score === null ? null : String(entry.score),
            isAbsent: entry.isAbsent,
            updatedBy: auth.userId,
            updatedAt: new Date(),
          },
        });
    }
  });

  await writeAudit({
    actorId: auth.userId,
    action: 'RESULT_SCORES_SAVED',
    entityType: 'result_sheets',
    entityId: sheetId,
    newValue: { count: entries.length },
    ip,
  });

  return getSheetOrThrow(sheetId);
}

/** Recomputes per-student totals, grades and positions from the stored entries. */
async function recomputeSheetSummaries(sheetId: string) {
  const sheet = await getSheetOrThrow(sheetId);

  const boundaries = await db
    .select()
    .from(gradeBoundaries)
    .where(eq(gradeBoundaries.schemeId, sheet.schemeId))
    .orderBy(sql`min_score desc`);

  const components = await db
    .select({ id: assessmentComponents.id, maxScore: assessmentComponents.maxScore })
    .from(assessmentComponents)
    .where(eq(assessmentComponents.schemeId, sheet.schemeId));

  const totalMax = components.reduce((acc, c) => acc + c.maxScore, 0);
  if (totalMax === 0) throw new BadRequestError('This grading scheme has no assessment components.');

  const rows = await db
    .select({
      enrollmentId: resultEntries.enrollmentId,
      score: resultEntries.score,
      isAbsent: resultEntries.isAbsent,
      componentMax: assessmentComponents.maxScore,
    })
    .from(resultEntries)
    .innerJoin(assessmentComponents, eq(resultEntries.componentId, assessmentComponents.id))
    .where(eq(resultEntries.sheetId, sheetId));

  const byEnrollment = new Map<string, { total: number; max: number; allAbsent: boolean }>();
  for (const row of rows) {
    const entry = byEnrollment.get(row.enrollmentId) ?? { total: 0, max: 0, allAbsent: true };
    entry.max += row.componentMax;
    if (!row.isAbsent && row.score !== null) {
      entry.total += Number(row.score);
      entry.allAbsent = false;
    }
    byEnrollment.set(row.enrollmentId, entry);
  }

  const percentaged = Array.from(byEnrollment.entries()).map(([enrollmentId, agg]) => {
    const scaled = (agg.total / totalMax) * 100;
    const boundary = boundaries.find((b) => scaled >= b.minScore && scaled <= b.maxScore);
    return {
      enrollmentId,
      total: agg.total,
      grade: agg.allAbsent ? null : boundary?.grade ?? null,
      remark: agg.allAbsent ? null : boundary?.remark ?? null,
      scaled,
    };
  });

  const sorted = [...percentaged].sort((a, b) => b.scaled - a.scaled);
  const positionByEnrollment = new Map(
    sorted.map((row, idx) => [row.enrollmentId, idx + 1] as const),
  );
  const classAverage =
    percentaged.length === 0
      ? 0
      : percentaged.reduce((acc, r) => acc + r.scaled, 0) / percentaged.length;

  await db.transaction(async (tx) => {
    await tx.delete(resultSummaries).where(eq(resultSummaries.sheetId, sheetId));
    if (percentaged.length > 0) {
      await tx.insert(resultSummaries).values(
        percentaged.map((row) => ({
          sheetId,
          enrollmentId: row.enrollmentId,
          total: String(row.total),
          grade: row.grade,
          remark: row.remark,
          subjectPosition: positionByEnrollment.get(row.enrollmentId)!,
          classAverage: String(classAverage.toFixed(2)),
        })),
      );
    }
  });
}

export async function updateSheetEntry(
  auth: AuthenticatedUser,
  sheetId: string,
  entryId: string,
  input: { score: number | null; isAbsent: boolean },
  ip: string | null,
) {
  const sheet = await getSheetOrThrow(sheetId);
  if (sheet.status !== 'DRAFT') {
    throw new BadRequestError('Scores can only be edited while the sheet is in DRAFT.');
  }
  if (!(await isAuthorizedSheetTeacher(auth.userId, sheet))) {
    throw new ForbiddenError('You are not the assigned subject teacher for this sheet.');
  }

  const [component] = await db
    .select({ maxScore: assessmentComponents.maxScore, schemeId: assessmentComponents.schemeId })
    .from(resultEntries)
    .innerJoin(assessmentComponents, eq(resultEntries.componentId, assessmentComponents.id))
    .where(and(eq(resultEntries.id, entryId), eq(resultEntries.sheetId, sheetId)))
    .limit(1);
  if (!component) throw new NotFoundError('Result entry');

  if (!input.isAbsent && input.score !== null && input.score > component.maxScore) {
    throw new BadRequestError(`The score exceeds this component\u2019s maximum of ${component.maxScore}.`);
  }

  const [updated] = await db
    .update(resultEntries)
    .set({
      score: input.isAbsent ? null : input.score === null ? null : String(input.score),
      isAbsent: input.isAbsent,
      updatedBy: auth.userId,
      updatedAt: new Date(),
    })
    .where(and(eq(resultEntries.id, entryId), eq(resultEntries.sheetId, sheetId)))
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'RESULT_ENTRY_UPDATED',
    entityType: 'result_entries',
    entityId: entryId,
    newValue: input,
    ip,
  });

  return updated!;
}

/** Class teacher submits the whole class's sheets for approval. */
export async function submitResultSheet(auth: AuthenticatedUser, sheetId: string, ip: string | null) {
  assertPermission(auth, PERMISSIONS.RESULTS_SUBMIT);

  const sheet = await getSheetOrThrow(sheetId);
  if (sheet.status !== 'DRAFT') {
    throw new BadRequestError('Only DRAFT sheets can be submitted.');
  }

  const isClassTeacher = await db
    .select({ id: classTeacherAssignments.id })
    .from(classTeacherAssignments)
    .innerJoin(staffTable, eq(staffTable.id, classTeacherAssignments.staffId))
    .where(
      and(
        eq(staffTable.userId, auth.userId),
        eq(classTeacherAssignments.classId, sheet.classId),
        sql`${classTeacherAssignments.endDate} IS NULL`,
      ),
    )
    .limit(1);

  if (isClassTeacher.length === 0) {
    throw new ForbiddenError('Only the class teacher can submit results for approval.');
  }

  await recomputeSheetSummaries(sheetId);

  const [submitted] = await db
    .update(resultSheets)
    .set({ status: 'SUBMITTED', submittedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(resultSheets.id, sheetId), eq(resultSheets.status, 'DRAFT')))
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'RESULT_SHEET_SUBMITTED',
    entityType: 'result_sheets',
    entityId: sheetId,
    ip,
  });

  return submitted!;
}

/** Returning a sheet reopens it for the subject teacher. */
export async function returnResultSheet(
  auth: AuthenticatedUser,
  sheetId: string,
  input: { note?: string | null },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.RESULTS_APPROVE);

  const sheet = await getSheetOrThrow(sheetId);
  if (sheet.status !== 'SUBMITTED') {
    throw new BadRequestError('Only SUBMITTED sheets can be returned.');
  }

  const [returned] = await db
    .update(resultSheets)
    .set({
      status: 'DRAFT',
      submittedAt: null,
      returnedNote: input.note ?? null,
      updatedAt: new Date(),
    })
    .where(and(eq(resultSheets.id, sheetId), eq(resultSheets.status, 'SUBMITTED')))
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'RESULT_SHEET_RETURNED',
    entityType: 'result_sheets',
    entityId: sheetId,
    newValue: { note: input.note ?? null },
    ip,
  });

  return returned!;
}

/* -------------------------- Class approvals ------------------------------ */

export async function listResultApprovals(auth: AuthenticatedUser, query: { termId?: string; classId?: string; status?: string }) {
  assertPermission(auth, [PERMISSIONS.RESULTS_SUBMIT, PERMISSIONS.RESULTS_APPROVE]);

  const conditions = [];
  if (query.termId) conditions.push(eq(classTermResultApprovals.termId, query.termId));
  if (query.classId) conditions.push(eq(classTermResultApprovals.classId, query.classId));
  if (query.status) conditions.push(sql`${classTermResultApprovals.status} = ${query.status}`);

  return db
    .select({
      id: classTermResultApprovals.id,
      classId: classTermResultApprovals.classId,
      termId: classTermResultApprovals.termId,
      status: classTermResultApprovals.status,
      submittedAt: classTermResultApprovals.submittedAt,
      approvedAt: classTermResultApprovals.approvedAt,
      lockedAt: classTermResultApprovals.lockedAt,
      className: sql<string>`(select name from class_levels cl where cl.id = c.level_id) || ' ' || ${classes.arm}`,
      submittedByEmail: sql<string | null>`(select u.email from users u where u.id = ${classTermResultApprovals.submittedBy})`,
    })
    .from(classTermResultApprovals)
    .innerJoin(classesTable, eq(classesTable.id, classTermResultApprovals.classId))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(classTermResultApprovals.updatedAt));
}

async function getOrCreateApproval(classId: string, termId: string) {
  const [existing] = await db
    .select()
    .from(classTermResultApprovals)
    .where(and(eq(classTermResultApprovals.classId, classId), eq(classTermResultApprovals.termId, termId)))
    .limit(1);
  if (existing) return existing;

  const [created] = await db
    .insert(classTermResultApprovals)
    .values({ classId, termId, status: 'DRAFT' })
    .onConflictDoNothing({ target: [classTermResultApprovals.classId, classTermResultApprovals.termId] })
    .returning();
  if (created) return created;

  const [raced] = await db
    .select()
    .from(classTermResultApprovals)
    .where(and(eq(classTermResultApprovals.classId, classId), eq(classTermResultApprovals.termId, termId)))
    .limit(1);
  return raced!;
}

export async function submitClassResults(
  auth: AuthenticatedUser,
  classId: string,
  termId: string,
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.RESULTS_SUBMIT);

  const sheets = await db
    .select({ id: resultSheets.id, status: resultSheets.status })
    .from(resultSheets)
    .where(and(eq(resultSheets.classId, classId), eq(resultSheets.termId, termId)));

  if (sheets.length === 0) throw new BadRequestError('No result sheets exist for this class and term.');
  if (sheets.some((s) => s.status === 'DRAFT')) {
    throw new BadRequestError('All subject sheets must be submitted before class results can go for approval.');
  }

  const approval = await getOrCreateApproval(classId, termId);
  if (approval.status !== 'DRAFT') {
    throw new BadRequestError(`This class's results are already ${approval.status}.`);
  }

  const [submitted] = await db
    .update(classTermResultApprovals)
    .set({ status: 'SUBMITTED', submittedBy: auth.userId, submittedAt: new Date(), updatedAt: new Date() })
    .where(eq(classTermResultApprovals.id, approval.id))
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'CLASS_RESULTS_SUBMITTED',
    entityType: 'class_term_result_approvals',
    entityId: approval.id,
    ip,
  });

  return submitted!;
}

export async function approveClassResults(auth: AuthenticatedUser, approvalId: string, ip: string | null) {
  assertPermission(auth, PERMISSIONS.RESULTS_APPROVE);

  const [updated] = await db
    .update(classTermResultApprovals)
    .set({ status: 'APPROVED', approvedBy: auth.userId, approvedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(classTermResultApprovals.id, approvalId), eq(classTermResultApprovals.status, 'SUBMITTED')))
    .returning();

  if (!updated) throw new BadRequestError('Only SUBMITTED class results can be approved.');

  await writeAudit({
    actorId: auth.userId,
    action: 'CLASS_RESULTS_APPROVED',
    entityType: 'class_term_result_approvals',
    entityId: approvalId,
    ip,
  });

  return updated;
}

export async function returnClassResults(
  auth: AuthenticatedUser,
  approvalId: string,
  input: { note?: string | null },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.RESULTS_APPROVE);

  const [updated] = await db
    .update(classTermResultApprovals)
    .set({
      status: 'DRAFT',
      returnedBy: auth.userId,
      returnedAt: new Date(),
      returnNote: input.note ?? null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(classTermResultApprovals.id, approvalId),
        inArray(classTermResultApprovals.status, ['SUBMITTED', 'APPROVED']),
      ),
    )
    .returning();

  if (!updated) throw new BadRequestError('Only SUBMITTED or APPROVED class results can be returned.');

  await writeAudit({
    actorId: auth.userId,
    action: 'CLASS_RESULTS_RETURNED',
    entityType: 'class_term_result_approvals',
    entityId: approvalId,
    newValue: { note: input.note ?? null },
    ip,
  });

  return updated!;
}

/** Publishing/locking publishes every sheet in the class for that term. */
export async function lockClassResults(auth: AuthenticatedUser, approvalId: string, ip: string | null) {
  assertPermission(auth, PERMISSIONS.RESULTS_APPROVE);

  const approval = await db.transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(classTermResultApprovals)
      .where(eq(classTermResultApprovals.id, approvalId))
      .for('update');
    if (!locked) throw new NotFoundError('Approval');
    if (locked.status !== 'APPROVED') {
      throw new BadRequestError('Only APPROVED class results can be locked/published.');
    }

    const [updated] = await tx
      .update(classTermResultApprovals)
      .set({ status: 'LOCKED', lockedAt: new Date(), updatedAt: new Date() })
      .where(eq(classTermResultApprovals.id, approvalId))
      .returning();

    const sheets = await tx
      .select({ id: resultSheets.id })
      .from(resultSheets)
      .where(and(eq(resultSheets.classId, locked.classId), eq(resultSheets.termId, locked.termId)));

    await tx
      .update(resultSheets)
      .set({ status: 'PUBLISHED', publishedAt: new Date(), publishedBy: auth.userId, updatedAt: new Date() })
      .where(
        and(
          eq(resultSheets.classId, locked.classId),
          eq(resultSheets.termId, locked.termId),
          eq(resultSheets.status, 'SUBMITTED'),
        ),
      );

    return { approval: updated!, sheetCount: sheets.length };
  });

  await writeAudit({
    actorId: auth.userId,
    action: 'CLASS_RESULTS_LOCKED',
    entityType: 'class_term_result_approvals',
    entityId: approvalId,
    newValue: { sheetCount: approval.sheetCount },
    ip,
  });

  return approval.approval;
}

/** Unlocks a locked class result, returns it to APPROVED for corrections. */
export async function unlockClassResults(auth: AuthenticatedUser, approvalId: string, ip: string | null) {
  assertPermission(auth, PERMISSIONS.RESULTS_UNLOCK);

  const [updated] = await db
    .update(classTermResultApprovals)
    .set({ status: 'APPROVED', lockedAt: null, updatedAt: new Date() })
    .where(and(eq(classTermResultApprovals.id, approvalId), eq(classTermResultApprovals.status, 'LOCKED')))
    .returning();

  if (!updated) throw new BadRequestError('Only LOCKED class results can be unlocked.');

  await writeAudit({
    actorId: auth.userId,
    action: 'CLASS_RESULTS_UNLOCKED',
    entityType: 'class_term_result_approvals',
    entityId: approvalId,
    ip,
  });

  return updated;
}

/* ------------------------- Student result views --------------------------- */

export async function getStudentResults(auth: AuthenticatedUser, studentId: string, termId?: string) {
  assertPermission(auth, [PERMISSIONS.STUDENTS_READ, PERMISSIONS.RESULTS_ENTRY, PERMISSIONS.RESULTS_SUBMIT, PERMISSIONS.RESULTS_APPROVE]);

  const conditions = [
    eq(enrollments.studentId, studentId),
    eq(resultSheets.status, 'PUBLISHED'),
  ];
  if (termId) conditions.push(eq(resultSheets.termId, termId));

  return db
    .select({
      sheetId: resultSheets.id,
      termId: resultSheets.termId,
      subjectName: sql<string>`(select name from subjects s2 where s2.id = ${resultSheets.subjectId})`,
      total: resultSummaries.total,
      grade: resultSummaries.grade,
      remark: resultSummaries.remark,
      subjectPosition: resultSummaries.subjectPosition,
      classAverage: resultSummaries.classAverage,
    })
    .from(resultSummaries)
    .innerJoin(resultSheets, eq(resultSummaries.sheetId, resultSheets.id))
    .innerJoin(enrollments, eq(resultSummaries.enrollmentId, enrollments.id))
    .where(and(...conditions))
    .orderBy(asc(resultSheets.termId));
}

export async function getClassResults(auth: AuthenticatedUser, classId: string, termId: string) {
  assertPermission(auth, [PERMISSIONS.STUDENTS_READ, PERMISSIONS.RESULTS_ENTRY, PERMISSIONS.RESULTS_SUBMIT, PERMISSIONS.RESULTS_APPROVE]);

  return db
    .select({
      enrollmentId: resultSummaries.enrollmentId,
      studentName: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
      regNo: students.regNo,
      subjectName: sql<string>`(select name from subjects s2 where s2.id = ${resultSheets.subjectId})`,
      total: resultSummaries.total,
      grade: resultSummaries.grade,
      subjectPosition: resultSummaries.subjectPosition,
    })
    .from(resultSummaries)
    .innerJoin(resultSheets, eq(resultSummaries.sheetId, resultSheets.id))
    .innerJoin(enrollments, eq(resultSummaries.enrollmentId, enrollments.id))
    .innerJoin(students, eq(enrollments.studentId, students.id))
    .where(and(eq(resultSheets.classId, classId), eq(resultSheets.termId, termId), eq(resultSheets.status, 'PUBLISHED')))
    .orderBy(asc(students.lastName));
}

export async function getClassResultSummary(auth: AuthenticatedUser, classId: string, termId: string) {
  const rows = await getClassResults(auth, classId, termId);

  const byEnrollment = new Map<string, { name: string; regNo: string; total: number; count: number }>();
  for (const row of rows) {
    const entry = byEnrollment.get(row.enrollmentId) ?? {
      name: row.studentName,
      regNo: row.regNo,
      total: 0,
      count: 0,
    };
    entry.total += Number(row.total ?? 0);
    entry.count += 1;
    byEnrollment.set(row.enrollmentId, entry);
  }

  const summaries = Array.from(byEnrollment.entries())
    .map(([enrollmentId, agg]) => ({
      enrollmentId,
      studentName: agg.name,
      regNo: agg.regNo,
      subjectCount: agg.count,
      average: agg.count === 0 ? 0 : Number((agg.total / agg.count).toFixed(2)),
    }))
    .sort((a, b) => b.average - a.average)
    .map((row, idx) => ({ ...row, position: idx + 1 }));

  return summaries;
}

/* --------------------------- Unlock requests ------------------------------ */

export async function requestResultUnlock(
  auth: AuthenticatedUser,
  input: { sheetId: string; reason: string },
  ip: string | null,
) {
  assertPermission(auth, [PERMISSIONS.RESULTS_SUBMIT, PERMISSIONS.RESULTS_ENTRY]);

  const [created] = await db
    .insert(resultUnlockRequests)
    .values({ sheetId: input.sheetId, requestedBy: auth.userId, reason: input.reason })
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'RESULT_UNLOCK_REQUESTED',
    entityType: 'result_unlock_requests',
    entityId: created!.id,
    newValue: { sheetId: input.sheetId },
    ip,
  });

  return created!;
}

export async function listResultUnlockRequests(auth: AuthenticatedUser, status?: string) {
  assertPermission(auth, PERMISSIONS.RESULTS_APPROVE);

  return db
    .select({
      id: resultUnlockRequests.id,
      sheetId: resultUnlockRequests.sheetId,
      reason: resultUnlockRequests.reason,
      status: resultUnlockRequests.status,
      requestedBy: resultUnlockRequests.requestedBy,
      createdAt: resultUnlockRequests.createdAt,
      handledAt: resultUnlockRequests.handledAt,
      note: resultUnlockRequests.note,
      requestedByEmail: sql<string | null>`(select u.email from users u where u.id = ${resultUnlockRequests.requestedBy})`,
    })
    .from(resultUnlockRequests)
    .where(status ? sql`${resultUnlockRequests.status} = ${status}` : undefined)
    .orderBy(desc(resultUnlockRequests.createdAt));
}

export async function resolveResultUnlockRequest(
  auth: AuthenticatedUser,
  requestId: string,
  decision: 'DONE' | 'REJECTED',
  note: string | null,
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.RESULTS_UNLOCK);

  const [request] = await db
    .select()
    .from(resultUnlockRequests)
    .where(eq(resultUnlockRequests.id, requestId))
    .limit(1);
  if (!request) throw new NotFoundError('Unlock request');
  if (request.status !== 'PENDING') throw new BadRequestError('This request has already been handled.');

  if (decision === 'DONE') {
    // Approving an unlock request reverts the sheet and the class approval so
    // the subject teacher can correct scores.
    const sheet = await getSheetOrThrow(request.sheetId);
    if (sheet.status === 'PUBLISHED') {
      await db
        .update(resultSheets)
        .set({ status: 'DRAFT', publishedAt: null, publishedBy: null, updatedAt: new Date() })
        .where(eq(resultSheets.id, sheet.id));
    }
  }

  const [updated] = await db
    .update(resultUnlockRequests)
    .set({ status: decision, handledBy: auth.userId, handledAt: new Date(), note })
    .where(eq(resultUnlockRequests.id, requestId))
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: decision === 'DONE' ? 'RESULT_UNLOCK_APPROVED' : 'RESULT_UNLOCK_REJECTED',
    entityType: 'result_unlock_requests',
    entityId: requestId,
    newValue: { note },
    ip,
  });

  return updated!;
}

/* --------------------------- Report comments ------------------------------ */

export async function saveTermReportComments(
  auth: AuthenticatedUser,
  input: { termId: string; enrollmentId: string; formTeacherComment?: string | null; principalComment?: string | null },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.RESULTS_SUBMIT);

  const [existing] = await db
    .select()
    .from(termReports)
    .where(and(eq(termReports.termId, input.termId), eq(termReports.enrollmentId, input.enrollmentId)))
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(termReports)
      .set({
        ...(input.formTeacherComment !== undefined ? { formTeacherComment: input.formTeacherComment } : {}),
        ...(input.principalComment !== undefined ? { principalComment: input.principalComment } : {}),
        commentsDoneAt: new Date(),
      })
      .where(eq(termReports.id, existing.id))
      .returning();
    return updated!;
  }

  const [created] = await db
    .insert(termReports)
    .values({
      termId: input.termId,
      enrollmentId: input.enrollmentId,
      formTeacherComment: input.formTeacherComment ?? null,
      principalComment: input.principalComment ?? null,
      commentsDoneAt: new Date(),
    })
    .returning();
  return created!;
}

export async function listClassTermReports(auth: AuthenticatedUser, classId: string, termId: string) {
  assertPermission(auth, [PERMISSIONS.STUDENTS_READ, PERMISSIONS.RESULTS_SUBMIT, PERMISSIONS.RESULTS_APPROVE]);

  return db
    .select({
      enrollmentId: termReports.enrollmentId,
      studentName: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
      regNo: students.regNo,
      totalScore: termReports.totalScore,
      average: termReports.average,
      position: termReports.position,
      classSize: termReports.classSize,
      formTeacherComment: termReports.formTeacherComment,
      principalComment: termReports.principalComment,
      publishedAt: termReports.publishedAt,
    })
    .from(termReports)
    .innerJoin(enrollments, eq(termReports.enrollmentId, enrollments.id))
    .innerJoin(students, eq(enrollments.studentId, students.id))
    .where(and(eq(termReports.termId, termId), eq(enrollments.classId, classId)))
    .orderBy(asc(termReports.position));
}

/** Aggregates published per-subject summaries into a term report card. */
export async function getStudentTermReport(auth: AuthenticatedUser, studentId: string, termId: string) {
  assertPermission(auth, [PERMISSIONS.STUDENTS_READ, PERMISSIONS.RESULTS_ENTRY, PERMISSIONS.RESULTS_SUBMIT, PERMISSIONS.RESULTS_APPROVE]);

  const subjects = await getStudentResults(auth, studentId, termId);
  const [approval] = await db
    .select({ status: classTermResultApprovals.status })
    .from(classTermResultApprovals)
    .innerJoin(enrollments, eq(enrollments.classId, classTermResultApprovals.classId))
    .where(and(eq(enrollments.studentId, studentId), eq(classTermResultApprovals.termId, termId)))
    .limit(1);

  const [report] = await db
    .select({
      totalScore: termReports.totalScore,
      average: termReports.average,
      position: termReports.position,
      classSize: termReports.classSize,
      formTeacherComment: termReports.formTeacherComment,
      principalComment: termReports.principalComment,
      daysPresent: termReports.daysPresent,
      daysAbsent: termReports.daysAbsent,
      publishedAt: termReports.publishedAt,
    })
    .from(termReports)
    .innerJoin(enrollments, eq(termReports.enrollmentId, enrollments.id))
    .where(and(eq(enrollments.studentId, studentId), eq(termReports.termId, termId)))
    .limit(1);

  const published = approval?.status === 'LOCKED';

  return {
    termId,
    published,
    subjects: published ? subjects : subjects.map((s) => ({ ...s, total: null, grade: null })),
    report: report ?? null,
  };
}
