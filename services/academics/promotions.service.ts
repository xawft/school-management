import 'server-only';

import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';

import { writeAudit } from '@/common/audit/audit';
import { BadRequestError, ForbiddenError, NotFoundError } from '@/common/errors/api-error';
import type { AuthenticatedUser } from '@/common/auth/session';
import { assertPermission, PERMISSIONS } from '@/common/guards/permissions';
import { db } from '@/db';
import {
  academicSessions,
  classLevels,
  classes,
  enrollments,
  promotionBatches,
  promotionDecisions,
  resultSummaries,
  resultSheets,
  students,
  terms,
} from '@/db/schema';

const MANAGE = PERMISSIONS.ACADEMICS_MANAGE;
const APPROVE = PERMISSIONS.RESULTS_APPROVE;

export async function listPromotionBatches(auth: AuthenticatedUser) {
  assertPermission(auth, [MANAGE, APPROVE]);

  return db
    .select({
      id: promotionBatches.id,
      fromSessionId: promotionBatches.fromSessionId,
      toSessionId: promotionBatches.toSessionId,
      classLevelId: promotionBatches.classLevelId,
      promotionThreshold: promotionBatches.promotionThreshold,
      status: promotionBatches.status,
      initiatedBy: promotionBatches.initiatedBy,
      createdAt: promotionBatches.createdAt,
      completedAt: promotionBatches.completedAt,
      fromSessionName: sql<string>`(select name from academic_sessions s1 where s1.id = ${promotionBatches.fromSessionId})`,
      toSessionName: sql<string>`(select name from academic_sessions s2 where s2.id = ${promotionBatches.toSessionId})`,
      levelName: sql<string>`(select name from class_levels cl where cl.id = ${promotionBatches.classLevelId})`,
    })
    .from(promotionBatches)
    .orderBy(desc(promotionBatches.createdAt));
}

export async function getPromotionBatch(auth: AuthenticatedUser, id: string) {
  assertPermission(auth, [MANAGE, APPROVE]);

  const [batch] = await db.select().from(promotionBatches).where(eq(promotionBatches.id, id)).limit(1);
  if (!batch) throw new NotFoundError('Promotion batch');

  const decisions = await db
    .select({
      id: promotionDecisions.id,
      studentId: promotionDecisions.studentId,
      studentName: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
      regNo: students.regNo,
      averageAtDecision: promotionDecisions.averageAtDecision,
      decision: promotionDecisions.decision,
      remarks: promotionDecisions.remarks,
      toEnrollmentId: promotionDecisions.toEnrollmentId,
      decidedBy: promotionDecisions.decidedBy,
    })
    .from(promotionDecisions)
    .innerJoin(students, eq(promotionDecisions.studentId, students.id))
    .where(eq(promotionDecisions.promotionBatchId, id))
    .orderBy(desc(promotionDecisions.averageAtDecision));

  return { ...batch, decisions };
}

/** Creates a DRAFT batch for one class level moving between two sessions. */
export async function createPromotionBatch(
  auth: AuthenticatedUser,
  input: { fromSessionId: string; toSessionId: string; classLevelId: string; promotionThreshold?: string },
  ip: string | null,
) {
  assertPermission(auth, MANAGE);

  if (input.fromSessionId === input.toSessionId) {
    throw new BadRequestError('The source and target sessions must be different.');
  }

  const [level] = await db
    .select({ id: classLevels.id, nextClassLevelId: classLevels.nextClassLevelId })
    .from(classLevels)
    .where(eq(classLevels.id, input.classLevelId))
    .limit(1);
  if (!level) throw new NotFoundError('Class level');

  const [created] = await db
    .insert(promotionBatches)
    .values({
      fromSessionId: input.fromSessionId,
      toSessionId: input.toSessionId,
      classLevelId: input.classLevelId,
      promotionThreshold: input.promotionThreshold ?? '45.00',
      initiatedBy: auth.userId,
      status: 'DRAFT',
    })
    .onConflictDoNothing({
      target: [promotionBatches.fromSessionId, promotionBatches.toSessionId, promotionBatches.classLevelId],
    })
    .returning();

  if (!created) throw new BadRequestError('A promotion batch for this level and sessions already exists.');

  await writeAudit({
    actorId: auth.userId,
    action: 'PROMOTION_BATCH_CREATED',
    entityType: 'promotion_batches',
    entityId: created.id,
    newValue: input,
    ip,
  });

  return created;
}

/**
 * Calculates the three-term average for each active enrollment from published
 * result summaries. Fees are deliberately never consulted here.
 */
export async function calculatePromotionBatch(auth: AuthenticatedUser, id: string, ip: string | null) {
  assertPermission(auth, MANAGE);

  const batch = await db.transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(promotionBatches)
      .where(eq(promotionBatches.id, id))
      .for('update');
    if (!locked) throw new NotFoundError('Promotion batch');
    if (locked.status !== 'DRAFT') {
      throw new BadRequestError(`Only DRAFT batches can be recalculated (currently ${locked.status}).`);
    }
    return locked;
  });

  const sourceEnrollments = await db
    .select({ id: enrollments.id, studentId: enrollments.studentId })
    .from(enrollments)
    .where(
      and(
        eq(enrollments.sessionId, batch.fromSessionId),
        eq(enrollments.classLevelId, batch.classLevelId),
        eq(enrollments.status, 'ACTIVE'),
      ),
    );

  if (sourceEnrollments.length === 0) {
    throw new BadRequestError('No active enrollments found for this batch.');
  }

  const sessionTerms = await db
    .select({ id: terms.id })
    .from(terms)
    .where(eq(terms.sessionId, batch.fromSessionId))
    .orderBy(asc(terms.number));
  const termIds = sessionTerms.map((t) => t.id);

  await db.delete(promotionDecisions).where(eq(promotionDecisions.promotionBatchId, id));

  const threshold = Number(batch.promotionThreshold);
  const nextLevelId = (
    await db
      .select({ nextClassLevelId: classLevels.nextClassLevelId })
      .from(classLevels)
      .where(eq(classLevels.id, batch.classLevelId))
      .limit(1)
  )[0]?.nextClassLevelId;

  const created: Array<{ decision: string; average: number | null }> = [];

  for (const enrollment of sourceEnrollments) {
    const termAverages: number[] = [];

    for (const termId of termIds) {
      const [row] = await db
        .select({
          avg: sql<string | null>`AVG(${resultSummaries.total})`,
        })
        .from(resultSummaries)
        .innerJoin(resultSheets, eq(resultSummaries.sheetId, resultSheets.id))
        .where(
          and(
            eq(resultSummaries.enrollmentId, enrollment.id),
            eq(resultSheets.termId, termId),
            eq(resultSheets.status, 'PUBLISHED'),
          ),
        );
      if (row?.avg !== null && row?.avg !== undefined) {
        termAverages.push(Number(row.avg));
      }
    }

    const sessionAverage =
      termAverages.length === 0
        ? null
        : Number((termAverages.reduce((a, b) => a + b, 0) / termAverages.length).toFixed(2));

    let decision: 'PROMOTED' | 'REPEATED' | 'GRADUATED';
    if (sessionAverage === null) {
      decision = 'REPEATED';
    } else if (sessionAverage >= threshold) {
      // A null next level does not automatically mean graduation; the school
      // still decides explicitly via an override if needed.
      decision = nextLevelId ? 'PROMOTED' : 'GRADUATED';
    } else {
      decision = 'REPEATED';
    }

    await db.insert(promotionDecisions).values({
      promotionBatchId: id,
      studentId: enrollment.studentId,
      fromEnrollmentId: enrollment.id,
      averageAtDecision: sessionAverage === null ? null : String(sessionAverage),
      decision,
      decidedBy: auth.userId,
    });

    created.push({ decision, average: sessionAverage });
  }

  await writeAudit({
    actorId: auth.userId,
    action: 'PROMOTION_BATCH_CALCULATED',
    entityType: 'promotion_batches',
    entityId: id,
    newValue: { count: created.length },
    ip,
  });

  return getPromotionBatch(auth, id);
}

/** Marks a calculated batch ready for approval. */
export async function submitPromotionBatch(auth: AuthenticatedUser, id: string, ip: string | null) {
  assertPermission(auth, MANAGE);

  const [updated] = await db
    .update(promotionBatches)
    .set({ status: 'PROCESSING', completedAt: null })
    .where(and(eq(promotionBatches.id, id), eq(promotionBatches.status, 'DRAFT')))
    .returning();

  if (!updated) throw new BadRequestError('Calculate the batch first (only DRAFT batches can be submitted).');

  await writeAudit({
    actorId: auth.userId,
    action: 'PROMOTION_BATCH_SUBMITTED',
    entityType: 'promotion_batches',
    entityId: id,
    ip,
  });

  return updated;
}

export async function approvePromotionBatch(auth: AuthenticatedUser, id: string, ip: string | null) {
  assertPermission(auth, APPROVE);

  const [updated] = await db
    .update(promotionBatches)
    .set({ status: 'COMPLETED' })
    .where(and(eq(promotionBatches.id, id), eq(promotionBatches.status, 'PROCESSING')))
    .returning();

  if (!updated) throw new BadRequestError('Only submitted batches can be approved.');

  await writeAudit({
    actorId: auth.userId,
    action: 'PROMOTION_BATCH_APPROVED',
    entityType: 'promotion_batches',
    entityId: id,
    ip,
  });

  return updated;
}

export async function cancelPromotionBatch(auth: AuthenticatedUser, id: string, ip: string | null) {
  assertPermission(auth, MANAGE);

  const [updated] = await db
    .update(promotionBatches)
    .set({ status: 'CANCELLED' })
    .where(and(eq(promotionBatches.id, id), inArray(promotionBatches.status, ['DRAFT', 'PROCESSING'])))
    .returning();

  if (!updated) throw new BadRequestError('Only DRAFT or submitted batches can be cancelled.');

  await writeAudit({
    actorId: auth.userId,
    action: 'PROMOTION_BATCH_CANCELLED',
    entityType: 'promotion_batches',
    entityId: id,
    ip,
  });

  return updated;
}

/** Principal override of a single decision; always requires a reason. */
export async function overridePromotionDecision(
  auth: AuthenticatedUser,
  decisionId: string,
  input: { decision: 'PROMOTED' | 'REPEATED' | 'GRADUATED' | 'WITHDRAWN' | 'TRANSFERRED'; reason: string },
  ip: string | null,
) {
  assertPermission(auth, APPROVE);

  if (!input.reason.trim()) {
    throw new BadRequestError('A reason is required to override a promotion decision.');
  }

  const [existing] = await db
    .select()
    .from(promotionDecisions)
    .where(eq(promotionDecisions.id, decisionId))
    .limit(1);
  if (!existing) throw new NotFoundError('Promotion decision');

  const [batch] = await db
    .select({ status: promotionBatches.status })
    .from(promotionBatches)
    .where(eq(promotionBatches.id, existing.promotionBatchId))
    .limit(1);
  if (batch?.status !== 'PROCESSING') {
    throw new BadRequestError('Decisions can only be overridden before the batch is executed.');
  }

  const [updated] = await db
    .update(promotionDecisions)
    .set({
      decision: input.decision,
      remarks: input.reason,
      decidedBy: auth.userId,
    })
    .where(eq(promotionDecisions.id, decisionId))
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'PROMOTION_DECISION_OVERRIDDEN',
    entityType: 'promotion_decisions',
    entityId: decisionId,
    oldValue: { decision: existing.decision },
    newValue: { decision: input.decision, reason: input.reason },
    ip,
  });

  return updated!;
}

/**
 * Executes the batch: ends the source enrollments (PROMOTED or REPEATED) and
 * creates new enrollments in the target session. Runs inside one transaction
 * so a failure leaves all enrollments untouched.
 */
export async function executePromotionBatch(auth: AuthenticatedUser, id: string, ip: string | null) {
  assertPermission(auth, APPROVE);

  const summary = await db.transaction(async (tx) => {
    const [batch] = await tx
      .select()
      .from(promotionBatches)
      .where(eq(promotionBatches.id, id))
      .for('update');
    if (!batch) throw new NotFoundError('Promotion batch');
    if (batch.status !== 'PROCESSING') {
      throw new BadRequestError('Only submitted (PROCESSING) batches can be executed.');
    }

    const decisions = await tx
      .select()
      .from(promotionDecisions)
      .where(eq(promotionDecisions.promotionBatchId, id))
      .for('update');

    const [level] = await tx
      .select({ nextClassLevelId: classLevels.nextClassLevelId })
      .from(classLevels)
      .where(eq(classLevels.id, batch.classLevelId))
      .limit(1);

    const executed = { promoted: 0, repeated: 0, graduated: 0, other: 0 };

    for (const decision of decisions) {
      const [sourceEnrollment] = await tx
        .select()
        .from(enrollments)
        .where(eq(enrollments.id, decision.fromEnrollmentId))
        .limit(1);
      if (!sourceEnrollment) continue;

      if (decision.decision === 'PROMOTED' || decision.decision === 'REPEATED') {
        if (!level?.nextClassLevelId && decision.decision === 'PROMOTED') {
          executed.other += 1;
          continue;
        }

        // End the source enrollment and open a new one in the target session.
        await tx
          .update(enrollments)
          .set({
            status: 'ENDED',
            endedAt: new Date().toISOString().slice(0, 10),
            endReason: decision.decision === 'PROMOTED' ? 'PROMOTED' : 'REPEATED',
          })
          .where(eq(enrollments.id, decision.fromEnrollmentId));

        const [newEnrollment] = await tx
          .insert(enrollments)
          .values({
            studentId: decision.studentId,
            classLevelId: decision.decision === 'PROMOTED' ? level!.nextClassLevelId! : batch.classLevelId,
            sessionId: batch.toSessionId,
            status: 'PENDING_PLACEMENT',
          })
          .onConflictDoNothing({ target: [enrollments.studentId, enrollments.sessionId] })
          .returning();

        await tx
          .update(promotionDecisions)
          .set({ toEnrollmentId: newEnrollment?.id ?? null })
          .where(eq(promotionDecisions.id, decision.id));

        if (decision.decision === 'PROMOTED') executed.promoted += 1;
        else executed.repeated += 1;
      } else if (decision.decision === 'GRADUATED') {
        await tx
          .update(enrollments)
          .set({
            status: 'ENDED',
            endedAt: new Date().toISOString().slice(0, 10),
            endReason: 'GRADUATED',
          })
          .where(eq(enrollments.id, decision.fromEnrollmentId));
        await tx
          .update(students)
          .set({ status: 'GRADUATED', updatedAt: new Date() })
          .where(eq(students.id, decision.studentId));
        executed.graduated += 1;
      } else {
        executed.other += 1;
      }
    }

    const [completedBatch] = await tx
      .update(promotionBatches)
      .set({ status: 'COMPLETED', completedAt: new Date() })
      .where(eq(promotionBatches.id, id))
      .returning();

    return { batch: completedBatch!, executed };
  });

  await writeAudit({
    actorId: auth.userId,
    action: 'PROMOTION_BATCH_EXECUTED',
    entityType: 'promotion_batches',
    entityId: id,
    newValue: summary.executed as unknown as Record<string, unknown>,
    ip,
  });

  return summary;
}
