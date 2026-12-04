import 'server-only';

import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';

import { writeAudit } from '@/common/audit/audit';
import { BadRequestError, NotFoundError } from '@/common/errors/api-error';
import type { AuthenticatedUser } from '@/common/auth/session';
import { assertPermission, PERMISSIONS } from '@/common/guards/permissions';
import { db } from '@/db';
import { alias } from 'drizzle-orm/pg-core';
import {
  classes,
  enrollments,
  invoiceGenerationBatchItems,
  invoiceGenerationBatches,
  invoiceLines,
  invoices,
  studentFeeSelections,
  feeStructures,
  feeStructureItems,
  students,
  terms,
} from '@/db/schema';
import { nextCounterValue } from '@/common/utils/counters';

const enrollmentForInvoice = alias(enrollments, 'e2');

/** One invoice per enrollment per term, enforced again by a unique index. */
async function generateInvoiceForEnrollment(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  input: {
    enrollmentId: string;
    feeStructureId: string;
    termId: string;
    createdBy: string;
  },
): Promise<{ status: 'CREATED' | 'SKIPPED_EXISTING' | 'FAILED'; invoiceId: string | null; error?: string }> {
  const structureItems = await tx
    .select({
      id: feeStructureItems.id,
      feeItemId: feeStructureItems.feeItemId,
      description: feeStructureItems.description,
      amountKobo: feeStructureItems.amountKobo,
      isRequired: feeStructureItems.isRequired,
      dueDate: feeStructureItems.dueDate,
    })
    .from(feeStructureItems)
    .where(eq(feeStructureItems.feeStructureId, input.feeStructureId));

  if (structureItems.length === 0) {
    return { status: 'FAILED', invoiceId: null, error: 'Fee structure has no items' };
  }

  const selections = await tx
    .select({
      feeStructureItemId: studentFeeSelections.feeStructureItemId,
      selectionId: studentFeeSelections.id,
    })
    .from(studentFeeSelections)
    .where(
      and(
        eq(studentFeeSelections.enrollmentId, input.enrollmentId),
        eq(studentFeeSelections.status, 'SELECTED'),
      ),
    );

  const selectableIds = new Set(selections.map((s) => s.feeStructureItemId));
  const selectionIdByItem = new Map(selections.map((s) => [s.feeStructureItemId, s.selectionId]));

  const lines = structureItems
    .filter((item) => item.isRequired || selectableIds.has(item.id))
    .map((item) => ({
      feeStructureItemId: item.id,
      feeItemId: item.feeItemId,
      studentFeeSelectionId: item.isRequired ? null : selectionIdByItem.get(item.id)!,
      isOptional: !item.isRequired,
      description: item.description,
      amountKobo: item.amountKobo,
      type: 'FEE' as const,
      createdBy: input.createdBy,
    }));

  if (lines.length === 0) {
    return { status: 'FAILED', invoiceId: null, error: 'No chargeable fee lines for this student' };
  }

  const [existing] = await tx
    .select({ id: invoices.id })
    .from(invoices)
    .where(
      and(eq(invoices.enrollmentId, input.enrollmentId), eq(invoices.termId, input.termId)),
    )
    .limit(1);
  if (existing) {
    return { status: 'SKIPPED_EXISTING', invoiceId: existing.id };
  }

  const invoiceNo = `INV-${new Date().getFullYear()}-${await nextCounterValue('invoice_no')}`;

  const [invoice] = await tx
    .insert(invoices)
    .values({
      invoiceNo,
      enrollmentId: input.enrollmentId,
      termId: input.termId,
      feeStructureId: input.feeStructureId,
      dueDate: structureItems.find((i) => i.dueDate)?.dueDate ?? null,
      createdBy: input.createdBy,
      status: 'UNPAID',
    })
    .onConflictDoNothing({ target: [invoices.enrollmentId, invoices.termId] })
    .returning();

  if (!invoice) {
    return { status: 'SKIPPED_EXISTING', invoiceId: null };
  }

  await tx.insert(invoiceLines).values(
    lines.map((line) => ({ ...line, invoiceId: invoice.id })),
  );

  return { status: 'CREATED', invoiceId: invoice.id };
}

export async function generateInvoicesForFeeStructure(
  auth: AuthenticatedUser,
  feeStructureId: string,
  options: { classId?: string; idempotencyKey?: string },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.INVOICES_GENERATE);

  const [structure] = await db
    .select({
      id: feeStructures.id,
      termId: feeStructures.termId,
      levelId: feeStructures.levelId,
      status: feeStructures.status,
    })
    .from(feeStructures)
    .where(eq(feeStructures.id, feeStructureId))
    .limit(1);
  if (!structure) throw new NotFoundError('Fee structure');
  if (structure.status !== 'PUBLISHED') {
    throw new BadRequestError('Invoices can only be generated from a PUBLISHED fee structure.');
  }

  const [term] = await db
    .select({ id: terms.id, sessionId: terms.sessionId })
    .from(terms)
    .where(eq(terms.id, structure.termId))
    .limit(1);
  if (!term) throw new NotFoundError('Term');

  const eligibleConditions = [
    eq(enrollments.classLevelId, structure.levelId),
    eq(enrollments.sessionId, term.sessionId),
    eq(enrollments.status, 'ACTIVE'),
  ];
  if (options.classId) eligibleConditions.push(eq(enrollments.classId, options.classId));

  const eligible = await db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(and(...eligibleConditions));

  if (eligible.length === 0) {
    throw new BadRequestError('No active enrollments match this fee structure.');
  }

  const idempotencyKey =
    options.idempotencyKey ?? `invoice-gen:${feeStructureId}:${options.classId ?? 'all'}`;

  const [batch] = await db
    .insert(invoiceGenerationBatches)
    .values({
      feeStructureId,
      status: 'PROCESSING',
      requestedBy: auth.userId,
      startedAt: new Date(),
      idempotencyKey,
      totalEligible: eligible.length,
    })
    .onConflictDoNothing({ target: invoiceGenerationBatches.idempotencyKey })
    .returning();

  if (!batch) {
    const [existingBatch] = await db
      .select()
      .from(invoiceGenerationBatches)
      .where(eq(invoiceGenerationBatches.idempotencyKey, idempotencyKey))
      .limit(1);
    return {
      deduplicated: true as const,
      batch: existingBatch!,
    };
  }

  let created = 0;
  let skipped = 0;
  let failed = 0;

  for (const enrollment of eligible) {
    try {
      const outcome = await db.transaction(async (tx) =>
        generateInvoiceForEnrollment(tx, {
          enrollmentId: enrollment.id,
          feeStructureId,
          termId: structure.termId,
          createdBy: auth.userId,
        }),
      );

      await db.insert(invoiceGenerationBatchItems).values({
        batchId: batch.id,
        enrollmentId: enrollment.id,
        invoiceId: outcome.invoiceId,
        status: outcome.status,
        errorCode: outcome.status === 'FAILED' ? 'INVOICE_GENERATION_FAILED' : null,
        errorMessage: outcome.error ?? null,
      });

      if (outcome.status === 'CREATED') created += 1;
      else if (outcome.status === 'SKIPPED_EXISTING') skipped += 1;
      else failed += 1;
    } catch (error) {
      failed += 1;
      await db.insert(invoiceGenerationBatchItems).values({
        batchId: batch.id,
        enrollmentId: enrollment.id,
        status: 'FAILED',
        errorCode: 'INVOICE_GENERATION_FAILED',
        errorMessage: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  const [completed] = await db
    .update(invoiceGenerationBatches)
    .set({
      status: failed === 0 ? 'COMPLETED' : failed === eligible.length ? 'FAILED' : 'COMPLETED_WITH_ERRORS',
      createdCount: created,
      skippedCount: skipped,
      failedCount: failed,
      completedAt: new Date(),
      summary: { created, skipped, failed },
    })
    .where(eq(invoiceGenerationBatches.id, batch.id))
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'INVOICES_GENERATED',
    entityType: 'invoice_generation_batches',
    entityId: batch.id,
    newValue: { created, skipped, failed, feeStructureId },
    ip,
  });

  return { deduplicated: false as const, batch: completed! };
}

export async function listInvoiceGenerationBatches(auth: AuthenticatedUser) {
  assertPermission(auth, PERMISSIONS.INVOICES_GENERATE);

  return db
    .select({
      id: invoiceGenerationBatches.id,
      feeStructureId: invoiceGenerationBatches.feeStructureId,
      status: invoiceGenerationBatches.status,
      requestedBy: invoiceGenerationBatches.requestedBy,
      requestedAt: invoiceGenerationBatches.requestedAt,
      startedAt: invoiceGenerationBatches.startedAt,
      completedAt: invoiceGenerationBatches.completedAt,
      totalEligible: invoiceGenerationBatches.totalEligible,
      createdCount: invoiceGenerationBatches.createdCount,
      skippedCount: invoiceGenerationBatches.skippedCount,
      failedCount: invoiceGenerationBatches.failedCount,
      idempotencyKey: invoiceGenerationBatches.idempotencyKey,
    })
    .from(invoiceGenerationBatches)
    .orderBy(desc(invoiceGenerationBatches.requestedAt))
    .limit(100);
}

export async function getInvoiceGenerationBatch(auth: AuthenticatedUser, id: string) {
  assertPermission(auth, PERMISSIONS.INVOICES_GENERATE);

  const [batch] = await db
    .select()
    .from(invoiceGenerationBatches)
    .where(eq(invoiceGenerationBatches.id, id))
    .limit(1);
  if (!batch) throw new NotFoundError('Invoice generation batch');

  const items = await db
    .select({
      id: invoiceGenerationBatchItems.id,
      enrollmentId: invoiceGenerationBatchItems.enrollmentId,
      studentName: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
      regNo: students.regNo,
      invoiceId: invoiceGenerationBatchItems.invoiceId,
      status: invoiceGenerationBatchItems.status,
      errorMessage: invoiceGenerationBatchItems.errorMessage,
      processedAt: invoiceGenerationBatchItems.processedAt,
    })
    .from(invoiceGenerationBatchItems)
    .innerJoin(enrollments, eq(invoiceGenerationBatchItems.enrollmentId, enrollments.id))
    .innerJoin(students, eq(enrollments.studentId, students.id))
    .where(eq(invoiceGenerationBatchItems.batchId, id));

  return { ...batch, items };
}

/** Retries only the FAILED items of a batch; created/skipped items are untouched. */
export async function retryInvoiceGenerationBatch(
  auth: AuthenticatedUser,
  id: string,
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.INVOICES_GENERATE);

  const [batch] = await db
    .select()
    .from(invoiceGenerationBatches)
    .where(eq(invoiceGenerationBatches.id, id))
    .limit(1);
  if (!batch) throw new NotFoundError('Invoice generation batch');
  if (batch.status === 'PROCESSING' || batch.status === 'PENDING') {
    throw new BadRequestError('This batch is still being processed.');
  }

  const failedItems = await db
    .select({ id: invoiceGenerationBatchItems.id, enrollmentId: invoiceGenerationBatchItems.enrollmentId })
    .from(invoiceGenerationBatchItems)
    .where(
      and(eq(invoiceGenerationBatchItems.batchId, id), eq(invoiceGenerationBatchItems.status, 'FAILED')),
    );

  if (failedItems.length === 0) {
    throw new BadRequestError('This batch has no failed items to retry.');
  }

  let recovered = 0;
  let stillFailed = 0;

  for (const item of failedItems) {
    try {
      const outcome = await db.transaction(async (tx) =>
        generateInvoiceForEnrollment(tx, {
          enrollmentId: item.enrollmentId,
          feeStructureId: batch.feeStructureId,
          termId: (
            await tx
              .select({ termId: feeStructures.termId })
              .from(feeStructures)
              .where(eq(feeStructures.id, batch.feeStructureId))
              .limit(1)
          )[0]!.termId,
          createdBy: auth.userId,
        }),
      );

      if (outcome.status === 'FAILED') {
        stillFailed += 1;
        await db
          .update(invoiceGenerationBatchItems)
          .set({
            attemptCount: sql`${invoiceGenerationBatchItems.attemptCount} + 1`,
            errorMessage: outcome.error ?? 'Unknown error',
          })
          .where(eq(invoiceGenerationBatchItems.id, item.id));
      } else {
        recovered += 1;
        await db
          .update(invoiceGenerationBatchItems)
          .set({
            status: outcome.status,
            invoiceId: outcome.invoiceId,
            attemptCount: sql`${invoiceGenerationBatchItems.attemptCount} + 1`,
            errorMessage: null,
            errorCode: null,
          })
          .where(eq(invoiceGenerationBatchItems.id, item.id));
      }
    } catch (error) {
      stillFailed += 1;
      await db
        .update(invoiceGenerationBatchItems)
        .set({
          attemptCount: sql`${invoiceGenerationBatchItems.attemptCount} + 1`,
          errorMessage: error instanceof Error ? error.message : 'Unknown error',
        })
        .where(eq(invoiceGenerationBatchItems.id, item.id));
    }
  }

  const [updated] = await db
    .update(invoiceGenerationBatches)
    .set({
      failedCount: stillFailed,
      createdCount: batch.createdCount + recovered,
      status: stillFailed === 0 ? 'COMPLETED' : 'COMPLETED_WITH_ERRORS',
      completedAt: stillFailed === 0 ? new Date() : batch.completedAt,
    })
    .where(eq(invoiceGenerationBatches.id, id))
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'INVOICE_BATCH_RETRIED',
    entityType: 'invoice_generation_batches',
    entityId: id,
    newValue: { recovered, stillFailed },
    ip,
  });

  return updated!;
}

export async function listInvoices(
  auth: AuthenticatedUser,
  query: { studentId?: string; termId?: string; status?: 'UNPAID' | 'PART_PAID' | 'PAID'; page?: number; limit?: number; offset?: number },
): Promise<{ items: unknown[]; total: number }> {
  assertPermission(auth, [PERMISSIONS.STUDENTS_FINANCES_READ_ALL, PERMISSIONS.STUDENTS_READ]);

  const conditions = [];
  if (query.studentId) {
    conditions.push(
      sql`${invoices.enrollmentId} in (select id from enrollments where student_id = ${query.studentId})`,
    );
  }
  if (query.termId) conditions.push(eq(invoices.termId, query.termId));
  if (query.status) conditions.push(eq(invoices.status, query.status));

  const where = conditions.length ? and(...conditions) : undefined;
  const limit = query.limit ?? 20;
  const offset = query.offset ?? 0;

  const items = await db
    .select({
      id: invoices.id,
      invoiceNo: invoices.invoiceNo,
      enrollmentId: invoices.enrollmentId,
      termId: invoices.termId,
      status: invoices.status,
      dueDate: invoices.dueDate,
      generatedAt: invoices.generatedAt,
      studentName: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
      regNo: students.regNo,
      className: sql<string>`(select name from class_levels cl where cl.id = ${enrollmentForInvoice.classLevelId}) || ' ' || ${classes.arm}`,
      chargedKobo: sql<number>`COALESCE((select sum(l.amount_kobo) from invoice_lines l where l.invoice_id = ${invoices.id}), 0)::bigint`.mapWith(Number),
      allocatedKobo: sql<number>`COALESCE((select sum(a.amount_kobo) from payment_allocations a where a.invoice_id = ${invoices.id}), 0)::bigint`.mapWith(Number),
    })
    .from(invoices)
    .innerJoin(enrollmentForInvoice, eq(enrollmentForInvoice.id, invoices.enrollmentId))
    .innerJoin(students, eq(students.id, enrollmentForInvoice.studentId))
    .innerJoin(classes, eq(classes.id, enrollmentForInvoice.classId))
    .where(where)
    .orderBy(desc(invoices.generatedAt))
    .limit(limit)
    .offset(offset);

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(invoices)
    .where(where);

  return { items, total: count };
}

export async function getInvoiceOrThrow(invoiceId: string) {
  const [invoice] = await db
    .select({
      id: invoices.id,
      invoiceNo: invoices.invoiceNo,
      enrollmentId: invoices.enrollmentId,
      termId: invoices.termId,
      status: invoices.status,
      dueDate: invoices.dueDate,
      generatedAt: invoices.generatedAt,
    })
    .from(invoices)
    .where(eq(invoices.id, invoiceId))
    .limit(1);
  if (!invoice) throw new NotFoundError('Invoice');
  return invoice;
}

export async function getInvoice(auth: AuthenticatedUser, invoiceId: string) {
  assertPermission(auth, [PERMISSIONS.STUDENTS_FINANCES_READ_ALL, PERMISSIONS.STUDENTS_READ]);
  const invoice = await getInvoiceOrThrow(invoiceId);

  const [header] = await db
    .select({
      studentName: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
      regNo: students.regNo,
    })
    .from(invoices)
    .innerJoin(enrollmentForInvoice, eq(enrollmentForInvoice.id, invoices.enrollmentId))
    .innerJoin(students, eq(students.id, enrollmentForInvoice.studentId))
    .where(eq(invoices.id, invoiceId));

  const lines = await db
    .select({
      id: invoiceLines.id,
      type: invoiceLines.type,
      description: invoiceLines.description,
      amountKobo: invoiceLines.amountKobo,
      isOptional: invoiceLines.isOptional,
      reason: invoiceLines.reason,
      createdAt: invoiceLines.createdAt,
    })
    .from(invoiceLines)
    .where(eq(invoiceLines.invoiceId, invoiceId))
    .orderBy(asc(invoiceLines.createdAt));

  const [totals] = await db
    .select({
      chargedKobo: sql<number>`COALESCE(SUM(${invoiceLines.amountKobo}), 0)::bigint`.mapWith(Number),
    })
    .from(invoiceLines)
    .where(eq(invoiceLines.invoiceId, invoiceId));

  const [allocationRow] = await db
    .select({
      allocatedKobo: sql<number>`COALESCE((select sum(a.amount_kobo) from payment_allocations a where a.invoice_id = ${invoices.id}), 0)::bigint`.mapWith(Number),
    })
    .from(invoices)
    .where(eq(invoices.id, invoiceId));

  return {
    ...invoice,
    studentName: header?.studentName ?? null,
    regNo: header?.regNo ?? null,
    lines,
    chargedKobo: totals?.chargedKobo ?? 0,
    allocatedKobo: allocationRow?.allocatedKobo ?? 0,
    balanceKobo: (totals?.chargedKobo ?? 0) - (allocationRow?.allocatedKobo ?? 0),
  };
}

export async function listStudentInvoices(auth: AuthenticatedUser, studentId: string) {
  assertPermission(auth, [PERMISSIONS.STUDENTS_FINANCES_READ_ALL, PERMISSIONS.STUDENTS_READ]);

  return db
    .select({
      id: invoices.id,
      invoiceNo: invoices.invoiceNo,
      termId: invoices.termId,
      status: invoices.status,
      dueDate: invoices.dueDate,
      generatedAt: invoices.generatedAt,
      chargedKobo: sql<number>`COALESCE((select sum(l.amount_kobo) from invoice_lines l where l.invoice_id = ${invoices.id}), 0)::bigint`.mapWith(Number),
      allocatedKobo: sql<number>`COALESCE((select sum(a.amount_kobo) from payment_allocations a where a.invoice_id = ${invoices.id}), 0)::bigint`.mapWith(Number),
    })
    .from(invoices)
    .innerJoin(enrollmentForInvoice, eq(enrollmentForInvoice.id, invoices.enrollmentId))
    .where(eq(enrollmentForInvoice.studentId, studentId))
    .orderBy(asc(invoices.generatedAt));
}
