import 'server-only';

import { and, asc, desc, eq, sql } from 'drizzle-orm';

import { writeAudit } from '@/common/audit/audit';
import { BadRequestError, ForbiddenError, NotFoundError } from '@/common/errors/api-error';
import type { AuthenticatedUser } from '@/common/auth/session';
import { assertPermission, PERMISSIONS } from '@/common/guards/permissions';
import { db } from '@/db';
import {
  classSubjectTeachers,
  classes,
  lessonNotes,
  staff,
  subjects,
  terms,
} from '@/db/schema';

async function isAssignmentOwner(userId: string, assignmentId: string) {
  const [row] = await db
    .select({ id: classSubjectTeachers.id })
    .from(classSubjectTeachers)
    .innerJoin(staff, eq(staff.id, classSubjectTeachers.staffId))
    .where(and(eq(classSubjectTeachers.id, assignmentId), eq(staff.userId, userId)))
    .limit(1);
  return !!row;
}

export async function listLessonNotes(
  auth: AuthenticatedUser,
  query: { classId?: string; subjectId?: string; termId?: string },
) {
  assertPermission(auth, [PERMISSIONS.RESULTS_ENTRY, PERMISSIONS.STUDENTS_READ]);

  const conditions = [];
  if (query.classId) conditions.push(eq(lessonNotes.classId, query.classId));
  if (query.subjectId) conditions.push(eq(lessonNotes.subjectId, query.subjectId));
  if (query.termId) conditions.push(eq(lessonNotes.termId, query.termId));

  return db
    .select({
      id: lessonNotes.id,
      classId: lessonNotes.classId,
      subjectId: lessonNotes.subjectId,
      termId: lessonNotes.termId,
      weekNumber: lessonNotes.weekNumber,
      topic: lessonNotes.topic,
      status: lessonNotes.status,
      createdAt: lessonNotes.createdAt,
      className: sql<string>`(select name from class_levels cl where cl.id = c.level_id) || ' ' || ${classes.arm}`,
      subjectName: subjects.name,
      termName: terms.name,
    })
    .from(lessonNotes)
    .innerJoin(classes, eq(lessonNotes.classId, classes.id))
    .innerJoin(subjects, eq(lessonNotes.subjectId, subjects.id))
    .innerJoin(terms, eq(lessonNotes.termId, terms.id))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(lessonNotes.createdAt));
}

export async function createLessonNote(
  auth: AuthenticatedUser,
  input: {
    classSubjectTeacherId: string;
    termId: string;
    weekNumber: number;
    topic: string;
    objectives: string[];
    content?: string | null;
    behaviouralOutcome?: string | null;
  },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.RESULTS_ENTRY);

  if (!(await isAssignmentOwner(auth.userId, input.classSubjectTeacherId))) {
    throw new ForbiddenError('You can only create lesson notes for your own teaching assignments.');
  }

  const [assignment] = await db
    .select({ classId: classSubjectTeachers.classId, subjectId: classSubjectTeachers.subjectId })
    .from(classSubjectTeachers)
    .where(eq(classSubjectTeachers.id, input.classSubjectTeacherId))
    .limit(1);
  if (!assignment) throw new NotFoundError('Teaching assignment');

  const [created] = await db
    .insert(lessonNotes)
    .values({
      classSubjectTeacherId: input.classSubjectTeacherId,
      classId: assignment.classId,
      subjectId: assignment.subjectId,
      termId: input.termId,
      weekNumber: input.weekNumber,
      topic: input.topic,
      objectives: input.objectives,
      content: input.content ?? null,
      behaviouralOutcome: input.behaviouralOutcome ?? null,
      status: 'DRAFT',
    })
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'LESSON_NOTE_CREATED',
    entityType: 'lesson_notes',
    entityId: created!.id,
    newValue: { topic: input.topic, week: input.weekNumber },
    ip,
  });

  return created!;
}

export async function getLessonNote(auth: AuthenticatedUser, id: string) {
  assertPermission(auth, [PERMISSIONS.RESULTS_ENTRY, PERMISSIONS.STUDENTS_READ]);

  const [note] = await db.select().from(lessonNotes).where(eq(lessonNotes.id, id)).limit(1);
  if (!note) throw new NotFoundError('Lesson note');
  return note;
}

export async function updateLessonNote(
  auth: AuthenticatedUser,
  id: string,
  input: {
    weekNumber?: number;
    topic?: string;
    objectives?: string[];
    content?: string | null;
    behaviouralOutcome?: string | null;
  },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.RESULTS_ENTRY);

  const [note] = await db.select().from(lessonNotes).where(eq(lessonNotes.id, id)).limit(1);
  if (!note) throw new NotFoundError('Lesson note');
  if (!(await isAssignmentOwner(auth.userId, note.classSubjectTeacherId))) {
    throw new ForbiddenError('You can only edit your own lesson notes.');
  }
  if (note.status === 'FINAL') {
    throw new BadRequestError('A finalized lesson note can no longer be edited.');
  }

  const [updated] = await db
    .update(lessonNotes)
    .set({
      ...(input.weekNumber !== undefined ? { weekNumber: input.weekNumber } : {}),
      ...(input.topic !== undefined ? { topic: input.topic } : {}),
      ...(input.objectives !== undefined ? { objectives: input.objectives } : {}),
      ...(input.content !== undefined ? { content: input.content } : {}),
      ...(input.behaviouralOutcome !== undefined ? { behaviouralOutcome: input.behaviouralOutcome } : {}),
      updatedAt: new Date(),
    })
    .where(eq(lessonNotes.id, id))
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'LESSON_NOTE_UPDATED',
    entityType: 'lesson_notes',
    entityId: id,
    ip,
  });

  return updated!;
}

export async function finalizeLessonNote(auth: AuthenticatedUser, id: string, ip: string | null) {
  assertPermission(auth, PERMISSIONS.RESULTS_ENTRY);

  const [note] = await db.select().from(lessonNotes).where(eq(lessonNotes.id, id)).limit(1);
  if (!note) throw new NotFoundError('Lesson note');
  if (!(await isAssignmentOwner(auth.userId, note.classSubjectTeacherId))) {
    throw new ForbiddenError('You can only finalize your own lesson notes.');
  }

  const [updated] = await db
    .update(lessonNotes)
    .set({ status: 'FINAL', updatedAt: new Date() })
    .where(and(eq(lessonNotes.id, id), eq(lessonNotes.status, 'DRAFT')))
    .returning();
  if (!updated) throw new BadRequestError('This lesson note is already finalized.');

  await writeAudit({ actorId: auth.userId, action: 'LESSON_NOTE_FINALIZED', entityType: 'lesson_notes', entityId: id, ip });
  return updated;
}

/** Returning a finalized note to draft, for corrections. */
export async function returnLessonNote(auth: AuthenticatedUser, id: string, ip: string | null) {
  assertPermission(auth, [PERMISSIONS.RESULTS_SUBMIT, PERMISSIONS.ACADEMICS_MANAGE]);

  const [updated] = await db
    .update(lessonNotes)
    .set({ status: 'DRAFT', updatedAt: new Date() })
    .where(and(eq(lessonNotes.id, id), eq(lessonNotes.status, 'FINAL')))
    .returning();
  if (!updated) throw new BadRequestError('Only finalized notes can be returned.');

  await writeAudit({ actorId: auth.userId, action: 'LESSON_NOTE_RETURNED', entityType: 'lesson_notes', entityId: id, ip });
  return updated;
}
