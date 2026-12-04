import 'server-only';

import { and, asc, eq, inArray, sql } from 'drizzle-orm';

import { writeAudit } from '@/common/audit/audit';
import { BadRequestError, ConflictError, NotFoundError } from '@/common/errors/api-error';
import type { AuthenticatedUser } from '@/common/auth/session';
import { assertPermission, PERMISSIONS } from '@/common/guards/permissions';
import { db } from '@/db';
import {
  classLevels,
  enrollments,
  feeItems,
  feeStructureItems,
  feeStructures,
  studentFeeSelections,
  terms,
} from '@/db/schema';

export async function listFeeItems(auth: AuthenticatedUser) {
  assertPermission(auth, PERMISSIONS.STUDENTS_READ);
  return db.select().from(feeItems).orderBy(asc(feeItems.name));
}

export async function createFeeItem(auth: AuthenticatedUser, input: { name: string }, ip: string | null) {
  assertPermission(auth, PERMISSIONS.FEES_MANAGE);

  const [existing] = await db
    .select({ id: feeItems.id })
    .from(feeItems)
    .where(eq(feeItems.name, input.name))
    .limit(1);
  if (existing) throw new ConflictError('A fee item with this name already exists.');

  const [created] = await db.insert(feeItems).values({ name: input.name }).returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'FEE_ITEM_CREATED',
    entityType: 'fee_items',
    entityId: created!.id,
    newValue: { name: input.name },
    ip,
  });

  return created!;
}

export async function updateFeeItem(
  auth: AuthenticatedUser,
  id: string,
  input: { name?: string; isActive?: boolean },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.FEES_MANAGE);

  const [updated] = await db
    .update(feeItems)
    .set({ ...(input.name !== undefined ? { name: input.name } : {}), ...(input.isActive !== undefined ? { isActive: input.isActive } : {}) })
    .where(eq(feeItems.id, id))
    .returning();

  if (!updated) throw new NotFoundError('Fee item');

  await writeAudit({
    actorId: auth.userId,
    action: 'FEE_ITEM_UPDATED',
    entityType: 'fee_items',
    entityId: id,
    newValue: input,
    ip,
  });

  return updated;
}

/** Fee items are catalog entries; deleting an unused one is safe, used ones are archived. */
export async function deleteFeeItem(auth: AuthenticatedUser, id: string, ip: string | null) {
  assertPermission(auth, PERMISSIONS.FEES_MANAGE);

  const [used] = await db
    .select({ id: feeStructureItems.id })
    .from(feeStructureItems)
    .where(eq(feeStructureItems.feeItemId, id))
    .limit(1);

  if (used) {
    const [archived] = await db
      .update(feeItems)
      .set({ isActive: false })
      .where(eq(feeItems.id, id))
      .returning();
    if (!archived) throw new NotFoundError('Fee item');
    await writeAudit({
      actorId: auth.userId,
      action: 'FEE_ITEM_ARCHIVED',
      entityType: 'fee_items',
      entityId: id,
      ip,
    });
    return { archived: true as const };
  }

  const [deleted] = await db.delete(feeItems).where(eq(feeItems.id, id)).returning();
  if (!deleted) throw new NotFoundError('Fee item');
  await writeAudit({ actorId: auth.userId, action: 'FEE_ITEM_DELETED', entityType: 'fee_items', entityId: id, ip });
  return { archived: false as const };
}

export async function listFeeStructures(
  auth: AuthenticatedUser,
  query: { termId?: string; levelId?: string; status?: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' },
) {
  assertPermission(auth, PERMISSIONS.STUDENTS_READ);

  const conditions = [];
  if (query.termId) conditions.push(eq(feeStructures.termId, query.termId));
  if (query.levelId) conditions.push(eq(feeStructures.levelId, query.levelId));
  if (query.status) conditions.push(eq(feeStructures.status, query.status));

  return db
    .select({
      id: feeStructures.id,
      termId: feeStructures.termId,
      levelId: feeStructures.levelId,
      revision: feeStructures.revision,
      status: feeStructures.status,
      title: feeStructures.title,
      notes: feeStructures.notes,
      publishedAt: feeStructures.publishedAt,
      archivedAt: feeStructures.archivedAt,
      createdAt: feeStructures.createdAt,
      termName: terms.name,
      sessionName: sql<string>`(select name from academic_sessions s where s.id = ${terms.sessionId})`,
      levelName: classLevels.name,
      totalKobo: sql<number>`COALESCE((select sum(i.amount_kobo) from fee_structure_items i where i.fee_structure_id = ${feeStructures.id}), 0)::bigint`.mapWith(Number),
    })
    .from(feeStructures)
    .innerJoin(terms, eq(feeStructures.termId, terms.id))
    .innerJoin(classLevels, eq(feeStructures.levelId, classLevels.id))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(asc(feeStructures.termId), asc(classLevels.rank), feeStructures.revision);
}

export async function getFeeStructure(auth: AuthenticatedUser, id: string) {
  assertPermission(auth, PERMISSIONS.STUDENTS_READ);

  const [structure] = await db
    .select({
      id: feeStructures.id,
      termId: feeStructures.termId,
      levelId: feeStructures.levelId,
      revision: feeStructures.revision,
      status: feeStructures.status,
      title: feeStructures.title,
      notes: feeStructures.notes,
      publishedAt: feeStructures.publishedAt,
      publishedBy: feeStructures.publishedBy,
      archivedAt: feeStructures.archivedAt,
      supersedesId: feeStructures.supersedesId,
      termName: terms.name,
      levelName: classLevels.name,
    })
    .from(feeStructures)
    .innerJoin(terms, eq(feeStructures.termId, terms.id))
    .innerJoin(classLevels, eq(feeStructures.levelId, classLevels.id))
    .where(eq(feeStructures.id, id))
    .limit(1);

  if (!structure) throw new NotFoundError('Fee structure');

  const items = await db
    .select({
      id: feeStructureItems.id,
      feeItemId: feeStructureItems.feeItemId,
      feeItemName: feeItems.name,
      description: feeStructureItems.description,
      amountKobo: feeStructureItems.amountKobo,
      isRequired: feeStructureItems.isRequired,
      dueDate: feeStructureItems.dueDate,
      position: feeStructureItems.position,
    })
    .from(feeStructureItems)
    .innerJoin(feeItems, eq(feeStructureItems.feeItemId, feeItems.id))
    .where(eq(feeStructureItems.feeStructureId, id))
    .orderBy(asc(feeStructureItems.position), asc(feeStructureItems.description));

  return { ...structure, items };
}

/** Creates a DRAFT structure; a DRAFT supersedes the published one's items via copy. */
export async function createFeeStructure(
  auth: AuthenticatedUser,
  input: { termId: string; levelId: string; title?: string | null; notes?: string | null },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.FEES_MANAGE);

  const [term] = await db.select({ id: terms.id }).from(terms).where(eq(terms.id, input.termId)).limit(1);
  if (!term) throw new NotFoundError('Term');

  const [{ nextRevision }] = await db
    .select({
      nextRevision: sql<number>`COALESCE(MAX(${feeStructures.revision}), 0)::int + 1`,
    })
    .from(feeStructures)
    .where(and(eq(feeStructures.termId, input.termId), eq(feeStructures.levelId, input.levelId)));

  const [created] = await db
    .insert(feeStructures)
    .values({
      termId: input.termId,
      levelId: input.levelId,
      revision: nextRevision,
      title: input.title ?? null,
      notes: input.notes ?? null,
      createdBy: auth.userId,
      status: 'DRAFT',
    })
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'FEE_STRUCTURE_CREATED',
    entityType: 'fee_structures',
    entityId: created!.id,
    newValue: { termId: input.termId, levelId: input.levelId, revision: nextRevision },
    ip,
  });

  return created!;
}

/** Only DRAFT structures may be edited (published/archived are immutable). */
export async function updateFeeStructure(
  auth: AuthenticatedUser,
  id: string,
  input: { title?: string | null; notes?: string | null },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.FEES_MANAGE);

  const [existing] = await db
    .select({ status: feeStructures.status })
    .from(feeStructures)
    .where(eq(feeStructures.id, id))
    .limit(1);
  if (!existing) throw new NotFoundError('Fee structure');
  if (existing.status !== 'DRAFT') {
    throw new BadRequestError('Published or archived fee structures are immutable. Create a new revision instead.');
  }

  const [updated] = await db
    .update(feeStructures)
    .set({
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      updatedAt: new Date(),
    })
    .where(eq(feeStructures.id, id))
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'FEE_STRUCTURE_UPDATED',
    entityType: 'fee_structures',
    entityId: id,
    oldValue: existing,
    newValue: input,
    ip,
  });

  return updated!;
}

export async function addFeeStructureItem(
  auth: AuthenticatedUser,
  structureId: string,
  input: {
    feeItemId: string;
    description: string;
    amountKobo: number;
    isRequired: boolean;
    dueDate?: string | null;
    position: number;
  },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.FEES_MANAGE);

  const [structure] = await db
    .select({ status: feeStructures.status })
    .from(feeStructures)
    .where(eq(feeStructures.id, structureId))
    .limit(1);
  if (!structure) throw new NotFoundError('Fee structure');
  if (structure.status !== 'DRAFT') {
    throw new BadRequestError('Fee structure items can only be changed while the structure is a DRAFT.');
  }

  const [created] = await db
    .insert(feeStructureItems)
    .values({ ...input, dueDate: input.dueDate ?? null, feeStructureId: structureId })
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'FEE_STRUCTURE_ITEM_ADDED',
    entityType: 'fee_structure_items',
    entityId: created!.id,
    newValue: input,
    ip,
  });

  return created!;
}

export async function updateFeeStructureItem(
  auth: AuthenticatedUser,
  structureId: string,
  itemId: string,
  input: { description?: string; amountKobo?: number; dueDate?: string | null; position?: number },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.FEES_MANAGE);

  const [structure] = await db
    .select({ status: feeStructures.status })
    .from(feeStructures)
    .where(eq(feeStructures.id, structureId))
    .limit(1);
  if (!structure) throw new NotFoundError('Fee structure');
  if (structure.status !== 'DRAFT') {
    throw new BadRequestError('Fee structure items can only be changed while the structure is a DRAFT.');
  }

  const [updated] = await db
    .update(feeStructureItems)
    .set({
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.amountKobo !== undefined ? { amountKobo: input.amountKobo } : {}),
      ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
      ...(input.position !== undefined ? { position: input.position } : {}),
    })
    .where(and(eq(feeStructureItems.id, itemId), eq(feeStructureItems.feeStructureId, structureId)))
    .returning();

  if (!updated) throw new NotFoundError('Fee structure item');

  await writeAudit({
    actorId: auth.userId,
    action: 'FEE_STRUCTURE_ITEM_UPDATED',
    entityType: 'fee_structure_items',
    entityId: itemId,
    newValue: input,
    ip,
  });

  return updated;
}

export async function deleteFeeStructureItem(
  auth: AuthenticatedUser,
  structureId: string,
  itemId: string,
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.FEES_MANAGE);

  const [structure] = await db
    .select({ status: feeStructures.status })
    .from(feeStructures)
    .where(eq(feeStructures.id, structureId))
    .limit(1);
  if (!structure) throw new NotFoundError('Fee structure');
  if (structure.status !== 'DRAFT') {
    throw new BadRequestError('Fee structure items can only be changed while the structure is a DRAFT.');
  }

  const [deleted] = await db
    .delete(feeStructureItems)
    .where(and(eq(feeStructureItems.id, itemId), eq(feeStructureItems.feeStructureId, structureId)))
    .returning();
  if (!deleted) throw new NotFoundError('Fee structure item');

  await writeAudit({
    actorId: auth.userId,
    action: 'FEE_STRUCTURE_ITEM_REMOVED',
    entityType: 'fee_structure_items',
    entityId: itemId,
    ip,
  });

  return deleted;
}

/** Publishing locks the structure; archiving hides it from new invoicing. */
export async function publishFeeStructure(auth: AuthenticatedUser, id: string, ip: string | null) {
  assertPermission(auth, PERMISSIONS.FEES_MANAGE);

  const result = await db.transaction(async (tx) => {
    const [structure] = await tx
      .select()
      .from(feeStructures)
      .where(eq(feeStructures.id, id))
      .limit(1)
      .for('update');
    if (!structure) throw new NotFoundError('Fee structure');
    if (structure.status !== 'DRAFT') {
      throw new BadRequestError('Only DRAFT fee structures can be published.');
    }

    const [itemCount] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(feeStructureItems)
      .where(eq(feeStructureItems.feeStructureId, id));
    if (!itemCount || itemCount.count === 0) {
      throw new BadRequestError('Add at least one fee item before publishing this structure.');
    }

    return tx
      .update(feeStructures)
      .set({ status: 'PUBLISHED', publishedBy: auth.userId, publishedAt: new Date(), updatedAt: new Date() })
      .where(eq(feeStructures.id, id))
      .returning();
  });

  await writeAudit({
    actorId: auth.userId,
    action: 'FEE_STRUCTURE_PUBLISHED',
    entityType: 'fee_structures',
    entityId: id,
    ip,
  });

  return result[0]!;
}

export async function archiveFeeStructure(auth: AuthenticatedUser, id: string, ip: string | null) {
  assertPermission(auth, PERMISSIONS.FEES_MANAGE);

  const [updated] = await db
    .update(feeStructures)
    .set({ status: 'ARCHIVED', archivedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(feeStructures.id, id), eq(feeStructures.status, 'PUBLISHED')))
    .returning();

  if (!updated) throw new BadRequestError('Only PUBLISHED fee structures can be archived.');

  await writeAudit({
    actorId: auth.userId,
    action: 'FEE_STRUCTURE_ARCHIVED',
    entityType: 'fee_structures',
    entityId: id,
    ip,
  });

  return updated;
}

/* ------------------------- Student fee selections ---------------------- */

export async function listStudentFeeOptions(auth: AuthenticatedUser, studentId: string) {
  assertPermission(auth, PERMISSIONS.STUDENTS_READ);

  const [currentEnrollment] = await db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(eq(enrollments.studentId, studentId))
    .orderBy(sql`created_at desc`)
    .limit(1);
  if (!currentEnrollment) throw new NotFoundError('Enrollment for student');

  return listEnrollmentFeeOptions(auth, currentEnrollment.id);
}

export async function listEnrollmentFeeOptions(auth: AuthenticatedUser, enrollmentId: string) {
  assertPermission(auth, PERMISSIONS.STUDENTS_READ);

  const [enrollment] = await db
    .select({
      id: enrollments.id,
      sessionId: enrollments.sessionId,
      levelId: enrollments.classLevelId,
    })
    .from(enrollments)
    .where(eq(enrollments.id, enrollmentId))
    .limit(1);
  if (!enrollment) throw new NotFoundError('Enrollment');

  const published = await db
    .select({
      id: feeStructures.id,
      termId: feeStructures.termId,
      levelId: feeStructures.levelId,
    })
    .from(feeStructures)
    .where(
      and(
        eq(feeStructures.levelId, enrollment.levelId),
        eq(feeStructures.status, 'PUBLISHED'),
        sql`${feeStructures.termId} in (select id from terms where session_id = ${enrollment.sessionId})`,
      ),
    );

  if (published.length === 0) return [];

  const publishedIds = published.map((p) => p.id);
  return db
    .select({
      feeStructureId: feeStructures.id,
      feeStructureItemId: feeStructureItems.id,
      feeItemName: feeItems.name,
      description: feeStructureItems.description,
      amountKobo: feeStructureItems.amountKobo,
      isRequired: feeStructureItems.isRequired,
      dueDate: feeStructureItems.dueDate,
    })
    .from(feeStructureItems)
    .innerJoin(feeItems, eq(feeStructureItems.feeItemId, feeItems.id))
    .innerJoin(feeStructures, eq(feeStructureItems.feeStructureId, feeStructures.id))
    .where(
      and(
        inArray(feeStructures.id, publishedIds),
        eq(feeItems.isActive, true),
      ),
    )
    .orderBy(asc(feeStructureItems.position));
}

export async function listStudentFeeSelections(auth: AuthenticatedUser, studentId: string) {
  assertPermission(auth, PERMISSIONS.STUDENTS_READ);

  return db
    .select({
      id: studentFeeSelections.id,
      enrollmentId: studentFeeSelections.enrollmentId,
      feeStructureItemId: studentFeeSelections.feeStructureItemId,
      description: feeStructureItems.description,
      amountKobo: feeStructureItems.amountKobo,
      isRequired: feeStructureItems.isRequired,
      status: studentFeeSelections.status,
      selectedAt: studentFeeSelections.selectedAt,
      chargedAt: studentFeeSelections.chargedAt,
      cancelledAt: studentFeeSelections.cancelledAt,
      note: studentFeeSelections.note,
    })
    .from(studentFeeSelections)
    .innerJoin(enrollments, eq(studentFeeSelections.enrollmentId, enrollments.id))
    .innerJoin(feeStructureItems, eq(studentFeeSelections.feeStructureItemId, feeStructureItems.id))
    .where(eq(enrollments.studentId, studentId))
    .orderBy(sql`${studentFeeSelections.selectedAt} desc`);
}

export async function createStudentFeeSelection(
  auth: AuthenticatedUser,
  studentId: string,
  input: { enrollmentId: string; feeStructureItemId: string },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.STUDENTS_READ);

  const [enrollment] = await db
    .select({ id: enrollments.id, studentId: enrollments.studentId })
    .from(enrollments)
    .where(eq(enrollments.id, input.enrollmentId))
    .limit(1);
  if (!enrollment) throw new NotFoundError('Enrollment');
  if (enrollment.studentId !== studentId) {
    throw new BadRequestError('This enrollment does not belong to the student.');
  }

  const [feeStructureItem] = await db
    .select({
      id: feeStructureItems.id,
      isRequired: feeStructureItems.isRequired,
      structureStatus: feeStructures.status,
    })
    .from(feeStructureItems)
    .innerJoin(feeStructures, eq(feeStructureItems.feeStructureId, feeStructures.id))
    .where(eq(feeStructureItems.id, input.feeStructureItemId))
    .limit(1);
  if (!feeStructureItem) throw new NotFoundError('Fee structure item');
  if (feeStructureItem.structureStatus !== 'PUBLISHED') {
    throw new BadRequestError('Optional fees can only be selected from a PUBLISHED fee structure.');
  }
  if (feeStructureItem.isRequired) {
    throw new BadRequestError('This fee is required and is included in every invoice automatically.');
  }

  const [created] = await db
    .insert(studentFeeSelections)
    .values({
      enrollmentId: input.enrollmentId,
      feeStructureItemId: input.feeStructureItemId,
      selectedByParentId: auth.userId,
      status: 'SELECTED',
    })
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'FEE_OPTION_SELECTED',
    entityType: 'student_fee_selections',
    entityId: created!.id,
    newValue: input,
    ip,
  });

  return created!;
}

export async function updateStudentFeeSelection(
  auth: AuthenticatedUser,
  studentId: string,
  selectionId: string,
  input: { status: 'SELECTED' | 'CANCELLED'; note?: string | null },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.STUDENTS_READ);

  const [selection] = await db
    .select({
      id: studentFeeSelections.id,
      status: studentFeeSelections.status,
      studentId: enrollments.studentId,
    })
    .from(studentFeeSelections)
    .innerJoin(enrollments, eq(studentFeeSelections.enrollmentId, enrollments.id))
    .where(eq(studentFeeSelections.id, selectionId))
    .limit(1);
  if (!selection) throw new NotFoundError('Fee selection');
  if (selection.studentId !== studentId) {
    throw new BadRequestError('This selection does not belong to the student.');
  }

  if (input.status === 'CANCELLED') {
    if (selection.status === 'CHARGED') {
      throw new BadRequestError(
        'This optional fee has already been charged on an invoice and can no longer be cancelled.',
      );
    }
    if (selection.status === 'CANCELLED') {
      throw new BadRequestError('This selection is already cancelled.');
    }
    const [cancelled] = await db
      .update(studentFeeSelections)
      .set({ status: 'CANCELLED', cancelledAt: new Date(), note: input.note ?? null })
      .where(eq(studentFeeSelections.id, selectionId))
      .returning();
    await writeAudit({
      actorId: auth.userId,
      action: 'FEE_OPTION_CANCELLED',
      entityType: 'student_fee_selections',
      entityId: selectionId,
      oldValue: { status: selection.status },
      newValue: { status: 'CANCELLED' },
      ip,
    });
    return cancelled!;
  }

  if (selection.status !== 'CANCELLED') {
    throw new BadRequestError('This selection is already active.');
  }

  const [restored] = await db
    .update(studentFeeSelections)
    .set({ status: 'SELECTED', cancelledAt: null, note: input.note ?? null })
    .where(eq(studentFeeSelections.id, selectionId))
    .returning();
  await writeAudit({
    actorId: auth.userId,
    action: 'FEE_OPTION_RESELECTED',
    entityType: 'student_fee_selections',
    entityId: selectionId,
    ip,
  });
  return restored!;
}
