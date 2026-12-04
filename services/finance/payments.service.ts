import 'server-only';

import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';

import { writeAudit } from '@/common/audit/audit';
import { BadRequestError, NotFoundError } from '@/common/errors/api-error';
import type { AuthenticatedUser } from '@/common/auth/session';
import { assertPermission, PERMISSIONS } from '@/common/guards/permissions';
import { db } from '@/db';
import {
  classes,
  enrollments,
  invoiceLines,
  invoices,
  parents,
  paymentAllocations,
  paymentReversalAllocations,
  paymentReversals,
  payments,
  schoolSettings,
  students,
} from '@/db/schema';
import { nextCounterValue } from '@/common/utils/counters';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const FINANCE_READ = [PERMISSIONS.STUDENTS_FINANCES_READ_ALL, PERMISSIONS.STUDENTS_FINANCES_READ_ASSIGNED];

async function getSettingsCacheBypass() {
  const [row] = await db
    .select({ allowOnlinePayments: schoolSettings.allowOnlinePayments })
    .from(schoolSettings)
    .limit(1);
  return row ?? null;
}

/* ---------------------------------------------------------------- */
/* Listing / reading                                                 */
/* ---------------------------------------------------------------- */

export async function listPayments(
  auth: AuthenticatedUser,
  query: { studentId?: string; payerParentId?: string; method?: string; status?: string; page?: number; limit?: number; offset?: number },
): Promise<{ items: unknown[]; total: number }> {
  assertPermission(auth, FINANCE_READ);

  const conditions = [];
  if (query.studentId) {
    conditions.push(
      sql`exists (select 1 from payment_allocations pa join invoices i on i.id = pa.invoice_id
            join enrollments e on e.id = i.enrollment_id where pa.payment_id = ${payments.id} and e.student_id = ${query.studentId})`,
    );
  }
  if (query.payerParentId) conditions.push(eq(payments.payerParentId, query.payerParentId));
  if (query.method) conditions.push(sql`${payments.method} = ${query.method}`);
  if (query.status) conditions.push(sql`${payments.status} = ${query.status}`);

  const where = conditions.length ? and(...conditions) : undefined;
  const limit = query.limit ?? 20;
  const offset = query.offset ?? 0;

  const items = await db
    .select({
      id: payments.id,
      reference: payments.reference,
      method: payments.method,
      status: payments.status,
      amountKobo: payments.amountKobo,
      currency: payments.currency,
      receiptNo: payments.receiptNo,
      paidAt: payments.paidAt,
      createdAt: payments.createdAt,
      payerName: sql<string | null>`(select p.first_name || ' ' || p.last_name from parents p where p.id = ${payments.payerParentId})`,
      recordedByName: sql<string | null>`(select (u.email) from users u where u.id = ${payments.recordedBy})`,
    })
    .from(payments)
    .where(where)
    .orderBy(desc(payments.createdAt))
    .limit(limit)
    .offset(offset);

  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(payments).where(where);

  return { items, total: count };
}

export async function getPaymentOrThrow(paymentId: string) {
  const [payment] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
  if (!payment) throw new NotFoundError('Payment');
  return payment;
}

export async function getPayment(auth: AuthenticatedUser, paymentId: string) {
  assertPermission(auth, FINANCE_READ);
  const payment = await getPaymentOrThrow(paymentId);
  const allocations = await listPaymentAllocations(auth, paymentId);
  return { ...payment, allocations: allocations.items };
}

export async function listPaymentAllocations(auth: AuthenticatedUser, paymentId: string) {
  assertPermission(auth, FINANCE_READ);
  await getPaymentOrThrow(paymentId);

  const items = await db
    .select({
      id: paymentAllocations.id,
      invoiceId: paymentAllocations.invoiceId,
      invoiceNo: invoices.invoiceNo,
      amountKobo: paymentAllocations.amountKobo,
      allocatedBy: paymentAllocations.allocatedBy,
      createdAt: paymentAllocations.createdAt,
    })
    .from(paymentAllocations)
    .innerJoin(invoices, eq(paymentAllocations.invoiceId, invoices.id))
    .where(eq(paymentAllocations.paymentId, paymentId))
    .orderBy(asc(paymentAllocations.createdAt));

  return { items };
}

export async function listStudentPayments(auth: AuthenticatedUser, studentId: string) {
  assertPermission(auth, FINANCE_READ);

  return db
    .selectDistinctOn([payments.createdAt, payments.id], {
      id: payments.id,
      reference: payments.reference,
      method: payments.method,
      status: payments.status,
      amountKobo: payments.amountKobo,
      receiptNo: payments.receiptNo,
      paidAt: payments.paidAt,
      createdAt: payments.createdAt,
    })
    .from(payments)
    .innerJoin(paymentAllocations, eq(paymentAllocations.paymentId, payments.id))
    .innerJoin(invoices, eq(paymentAllocations.invoiceId, invoices.id))
    .innerJoin(enrollments, eq(invoices.enrollmentId, enrollments.id))
    .where(eq(enrollments.studentId, studentId))
    .orderBy(desc(payments.createdAt), desc(payments.id))
    .limit(200);
}

export async function getStudentBalance(auth: AuthenticatedUser, studentId: string) {
  assertPermission(auth, FINANCE_READ);

  const [row] = await db
    .select({
      chargedKobo: sql<number>`COALESCE(SUM(${invoiceLines.amountKobo}), 0)::bigint`.mapWith(Number),
    })
    .from(invoiceLines)
    .innerJoin(invoices, eq(invoiceLines.invoiceId, invoices.id))
    .innerJoin(enrollments, and(eq(invoices.enrollmentId, enrollments.id), eq(enrollments.studentId, studentId)));

  const [paidRow] = await db
    .select({
      allocatedKobo: sql<number>`COALESCE(SUM(pa.amount_kobo), 0)::bigint`.mapWith(Number) ,
    })
    .from(paymentAllocations)
    .innerJoin(invoices, eq(paymentAllocations.invoiceId, invoices.id))
    .innerJoin(enrollments, eq(invoices.enrollmentId, enrollments.id))
    .where(eq(enrollments.studentId, studentId));

  const charged = row?.chargedKobo ?? 0;
  const allocated = paidRow?.allocatedKobo ?? 0;
  return { chargedKobo: charged, allocatedKobo: allocated, outstandingKobo: charged - allocated };
}

/* ---------------------------------------------------------------- */
/* Recording a manual (cash / bank transfer) payment                 */
/* ---------------------------------------------------------------- */

export async function recordManualPayment(
  auth: AuthenticatedUser,
  input: {
    payerParentId?: string | null;
    studentId?: string | null;
    method: 'CASH' | 'BANK_TRANSFER';
    amountKobo: number;
    bankReference?: string | null;
    note?: string | null;
    intendedAllocations: Array<{ invoiceId: string; amountKobo: number }>;
  },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.PAYMENTS_MANAGE);

  if (input.method === 'BANK_TRANSFER' && !input.bankReference?.trim()) {
    throw new BadRequestError('A bank reference is required for bank transfer payments.');
  }

  const receiptNo = `RCT-${new Date().getFullYear()}-${await nextCounterValue('payment_receipt')}`;
  const reference = `MAN-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

  const paymentId = await db.transaction(async (tx) => {
    const [payment] = await tx
      .insert(payments)
      .values({
        payerParentId: input.payerParentId ?? null,
        method: input.method,
        status: 'SUCCESS',
        amountKobo: input.amountKobo,
        reference,
        receiptNo,
        bankReference: input.bankReference ?? null,
        intendedAllocations: input.intendedAllocations,
        paidAt: new Date(),
        recordedBy: auth.userId,
        note: input.note ?? null,
      })
      .returning();

    await applyAllocations(tx, {
      paymentId: payment!.id,
      amountKobo: input.amountKobo,
      intendedAllocations: input.intendedAllocations,
      allocatedBy: auth.userId,
    });

    return payment!.id;
  });

  await writeAudit({
    actorId: auth.userId,
    action: 'PAYMENT_RECORDED',
    entityType: 'payments',
    entityId: paymentId,
    newValue: { method: input.method, amountKobo: input.amountKobo, reference },
    ip,
  });

  return getPaymentOrThrow(paymentId);
}

/**
 * Allocates a confirmed payment across invoices. Locks the payment and every
 * affected invoice row (in deterministic id order) before recomputing balances,
 * so two concurrent allocations cannot overpay an invoice.
 */
async function applyAllocations(
  tx: Tx,
  input: {
    paymentId: string;
    amountKobo: number;
    intendedAllocations: Array<{ invoiceId: string; amountKobo: number }>;
    allocatedBy: string;
  },
) {
  const total = input.intendedAllocations.reduce((acc, a) => acc + a.amountKobo, 0);
  if (total !== input.amountKobo) {
    throw new BadRequestError(
      `Allocation total (${total} kobo) must equal the payment amount (${input.amountKobo} kobo).`,
    );
  }

  const invoiceIds = input.intendedAllocations.map((a) => a.invoiceId).sort();
  const lockedInvoices = await tx
    .select({ id: invoices.id, status: invoices.status })
    .from(invoices)
    .where(inArray(invoices.id, invoiceIds))
    .for('update', { of: invoices });

  const byId = new Map(lockedInvoices.map((i) => [i.id, i]));
  for (const id of invoiceIds) {
    if (!byId.has(id)) throw new NotFoundError('Invoice');
  }

  const existingAllocations = await tx
    .select({
      invoiceId: paymentAllocations.invoiceId,
      allocated: sql<number>`COALESCE(SUM(${paymentAllocations.amountKobo}), 0)::bigint`.mapWith(Number),
    })
    .from(paymentAllocations)
    .where(inArray(paymentAllocations.invoiceId, invoiceIds))
    .groupBy(paymentAllocations.invoiceId);

  const allocatedSoFar = new Map(existingAllocations.map((r) => [r.invoiceId, r.allocated]));

  const lineTotals = await tx
    .select({
      invoiceId: invoiceLines.invoiceId,
      charged: sql<number>`COALESCE(SUM(${invoiceLines.amountKobo}), 0)::bigint`.mapWith(Number),
    })
    .from(invoiceLines)
    .where(inArray(invoiceLines.invoiceId, invoiceIds))
    .groupBy(invoiceLines.invoiceId);

  const chargedByInvoice = new Map(lineTotals.map((r) => [r.invoiceId, r.charged]));

  for (const allocation of input.intendedAllocations) {
    const charged = chargedByInvoice.get(allocation.invoiceId) ?? 0;
    const alreadyAllocated = allocatedSoFar.get(allocation.invoiceId) ?? 0;
    const balance = charged - alreadyAllocated;

    if (allocation.amountKobo > balance) {
      throw new BadRequestError(
        `Allocation exceeds this invoice's outstanding balance. Balance: ${balance} kobo.`,
      );
    }

    await tx.insert(paymentAllocations).values({
      paymentId: input.paymentId,
      invoiceId: allocation.invoiceId,
      amountKobo: allocation.amountKobo,
      allocatedBy: input.allocatedBy,
    });

    allocatedSoFar.set(allocation.invoiceId, alreadyAllocated + allocation.amountKobo);

    const newAllocated = allocatedSoFar.get(allocation.invoiceId)!;
    const newStatus = newAllocated >= charged ? 'PAID' : 'PART_PAID';
    await tx
      .update(invoices)
      .set({ status: newStatus })
      .where(eq(invoices.id, allocation.invoiceId));
  }
}

export async function allocatePayment(
  auth: AuthenticatedUser,
  paymentId: string,
  allocations: Array<{ invoiceId: string; amountKobo: number }>,
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.PAYMENTS_MANAGE);

  const payment = await getPaymentOrThrow(paymentId);
  if (payment.status !== 'SUCCESS' && payment.status !== 'PARTIALLY_REVERSED') {
    throw new BadRequestError('Only successful payments can be allocated.');
  }

  const availableKobo = await db.transaction(async (tx) => {
    const [locked] = await tx
      .select({ amountKobo: payments.amountKobo })
      .from(payments)
      .where(eq(payments.id, paymentId))
      .for('update');
    return locked!.amountKobo;
  });

  const existing = await db
    .select({ allocated: sql<number>`COALESCE(SUM(${paymentAllocations.amountKobo}), 0)::bigint`.mapWith(Number) })
    .from(paymentAllocations)
    .where(eq(paymentAllocations.paymentId, paymentId));

  const reversed = await db
    .select({
      reversed: sql<number>`COALESCE(SUM(${paymentReversalAllocations.amountKobo}), 0)::bigint`.mapWith(Number),
    })
    .from(paymentReversalAllocations)
    .innerJoin(paymentReversals, eq(paymentReversalAllocations.reversalId, paymentReversals.id))
    .where(and(eq(paymentReversals.paymentId, paymentId), eq(paymentReversals.status, 'COMPLETED')));

  const alreadyAllocated = existing[0]?.allocated ?? 0;
  const reversedKobo = reversed[0]?.reversed ?? 0;
  const unallocated = availableKobo - alreadyAllocated + reversedKobo;

  const requested = allocations.reduce((acc, a) => acc + a.amountKobo, 0);
  if (requested > unallocated) {
    throw new BadRequestError(
      `Requested allocation (${requested} kobo) exceeds the unallocated amount (${unallocated} kobo).`,
    );
  }

  await db.transaction(async (tx) => {
    await applyAllocations(tx, {
      paymentId,
      amountKobo: payment.amountKobo,
      intendedAllocations: allocations,
      allocatedBy: auth.userId,
    });
  });

  await writeAudit({
    actorId: auth.userId,
    action: 'PAYMENT_ALLOCATED',
    entityType: 'payments',
    entityId: paymentId,
    newValue: { allocations },
    ip,
  });

  return getPaymentOrThrow(paymentId);
}

/* ---------------------------------------------------------------- */
/* Reversals                                                        */
/* ---------------------------------------------------------------- */

export async function reversePayment(
  auth: AuthenticatedUser,
  paymentId: string,
  input: { amountKobo: number; reason: string },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.PAYMENTS_MANAGE);

  const payment = await getPaymentOrThrow(paymentId);
  if (payment.status === 'REVERSED') throw new BadRequestError('This payment is fully reversed.');
  if (payment.status === 'PENDING' || payment.status === 'FAILED') {
    throw new BadRequestError('Only successful payments can be reversed.');
  }

  const reversal = await db.transaction(async (tx) => {
    const [lockedPayment] = await tx
      .select({ amountKobo: payments.amountKobo })
      .from(payments)
      .where(eq(payments.id, paymentId))
      .for('update');

    const totalAllocatedRow = await tx
      .select({ allocated: sql<number>`COALESCE(SUM(${paymentAllocations.amountKobo}), 0)::bigint`.mapWith(Number) })
      .from(paymentAllocations)
      .where(eq(paymentAllocations.paymentId, paymentId));

    const [existingReversals] = await tx
      .select({
        reversed: sql<number>`COALESCE(SUM(${paymentReversalAllocations.amountKobo}), 0)::bigint`.mapWith(Number),
      })
      .from(paymentReversalAllocations)
      .innerJoin(paymentReversals, eq(paymentReversalAllocations.reversalId, paymentReversals.id))
      .where(and(eq(paymentReversals.paymentId, paymentId), eq(paymentReversals.status, 'COMPLETED')));

    const allocated = totalAllocatedRow[0]?.allocated ?? 0;
    const alreadyReversed = existingReversals?.reversed ?? 0;
    const reversible = allocated - alreadyReversed;

    if (input.amountKobo > reversible) {
      throw new BadRequestError(
        `Reversal amount (${input.amountKobo} kobo) exceeds the reversible amount (${reversible} kobo).`,
      );
    }

    const [reversalRow] = await tx
      .insert(paymentReversals)
      .values({
        paymentId,
        amountKobo: input.amountKobo,
        reason: input.reason,
        status: 'COMPLETED',
        requestedBy: auth.userId,
        processedBy: auth.userId,
        processedAt: new Date(),
      })
      .returning();

    // Reverse allocations in deterministic invoice order until the reversal
    // amount is exhausted, recalculating each invoice status.
    const paymentAllocationRows = await tx
      .select({
        id: paymentAllocations.id,
        invoiceId: paymentAllocations.invoiceId,
        amountKobo: paymentAllocations.amountKobo,
      })
      .from(paymentAllocations)
      .where(eq(paymentAllocations.paymentId, paymentId))
      .orderBy(asc(paymentAllocations.invoiceId))
      .for('update');

    const alreadyReversedByAllocation = await tx
      .select({
        paymentAllocationId: paymentReversalAllocations.paymentAllocationId,
        reversed: sql<number>`COALESCE(SUM(${paymentReversalAllocations.amountKobo}), 0)::bigint`.mapWith(Number),
      })
      .from(paymentReversalAllocations)
      .innerJoin(paymentReversals, eq(paymentReversalAllocations.reversalId, paymentReversals.id))
      .where(and(eq(paymentReversals.paymentId, paymentId), eq(paymentReversals.status, 'COMPLETED')))
      .groupBy(paymentReversalAllocations.paymentAllocationId);

    const reversedByAllocation = new Map(
      alreadyReversedByAllocation.map((r) => [r.paymentAllocationId, r.reversed]),
    );

    let remaining = input.amountKobo;
    for (const allocation of paymentAllocationRows) {
      if (remaining <= 0) break;
      const previouslyReversed = reversedByAllocation.get(allocation.id) ?? 0;
      const reversibleOnThis = allocation.amountKobo - previouslyReversed;
      if (reversibleOnThis <= 0) continue;

      const take = Math.min(reversibleOnThis, remaining);
      await tx.insert(paymentReversalAllocations).values({
        reversalId: reversalRow!.id,
        paymentAllocationId: allocation.id,
        amountKobo: take,
      });

      const netAllocated = allocation.amountKobo - previouslyReversed - take;
      const [lineTotal] = await tx
        .select({ charged: sql<number>`COALESCE(SUM(${invoiceLines.amountKobo}), 0)::bigint`.mapWith(Number) })
        .from(invoiceLines)
        .where(eq(invoiceLines.invoiceId, allocation.invoiceId));

      const charged = lineTotal?.charged ?? 0;
      const newStatus = netAllocated <= 0 ? 'UNPAID' : netAllocated < charged ? 'PART_PAID' : 'PAID';
      await tx.update(invoices).set({ status: newStatus }).where(eq(invoices.id, allocation.invoiceId));

      remaining -= take;
    }

    const fullyReversed = alreadyReversed + input.amountKobo >= (lockedPayment?.amountKobo ?? 0);
    await tx
      .update(payments)
      .set({ status: fullyReversed ? 'REVERSED' : 'PARTIALLY_REVERSED', updatedAt: new Date() })
      .where(eq(payments.id, paymentId));

    return reversalRow!;
  });

  await writeAudit({
    actorId: auth.userId,
    action: 'PAYMENT_REVERSED',
    entityType: 'payment_reversals',
    entityId: reversal.id,
    oldValue: { paymentStatus: payment.status },
    newValue: { amountKobo: input.amountKobo, reason: input.reason },
    ip,
  });

  return reversal;
}

export async function listPaymentReversals(auth: AuthenticatedUser, paymentId: string) {
  assertPermission(auth, FINANCE_READ);
  await getPaymentOrThrow(paymentId);

  return db
    .select({
      id: paymentReversals.id,
      amountKobo: paymentReversals.amountKobo,
      reason: paymentReversals.reason,
      status: paymentReversals.status,
      requestedBy: paymentReversals.requestedBy,
      processedBy: paymentReversals.processedBy,
      requestedAt: paymentReversals.requestedAt,
      processedAt: paymentReversals.processedAt,
    })
    .from(paymentReversals)
    .where(eq(paymentReversals.paymentId, paymentId))
    .orderBy(desc(paymentReversals.requestedAt));
}

/* ---------------------------------------------------------------- */
/* Paystack                                                        */
/* ---------------------------------------------------------------- */

export async function assertOnlinePaymentsEnabled() {
  const settings = await getSettingsCacheBypass();
  if (!settings?.allowOnlinePayments) {
    return false;
  }
  return true;
}

export async function listStudentPaymentHistory(auth: AuthenticatedUser, studentId: string) {
  assertPermission(auth, FINANCE_READ);

  const rows = await db
    .select({
      id: payments.id,
      reference: payments.reference,
      method: payments.method,
      status: payments.status,
      amountKobo: payments.amountKobo,
      receiptNo: payments.receiptNo,
      paidAt: payments.paidAt,
      createdAt: payments.createdAt,
      invoiceId: paymentAllocations.invoiceId,
      invoiceNo: invoices.invoiceNo,
      allocatedKobo: paymentAllocations.amountKobo,
      reversalKobo: sql<number>`COALESCE((select sum(ra.amount_kobo) from payment_reversal_allocations ra join payment_reversals r on r.id = ra.reversal_id where ra.payment_allocation_id = ${paymentAllocations.id} and r.status = 'COMPLETED'), 0)::bigint`.mapWith(Number),
    })
    .from(paymentAllocations)
    .innerJoin(payments, eq(paymentAllocations.paymentId, payments.id))
    .innerJoin(invoices, eq(paymentAllocations.invoiceId, invoices.id))
    .innerJoin(enrollments, eq(invoices.enrollmentId, enrollments.id))
    .where(eq(enrollments.studentId, studentId))
    .orderBy(desc(payments.createdAt))
    .limit(500);

  return rows;
}

export async function getBankPaymentDetails() {
  const [row] = await db
    .select({
      feeBankName: schoolSettings.feeBankName,
      feeAccountName: schoolSettings.feeAccountName,
      feeAccountNumber: schoolSettings.feeAccountNumber,
      feeBankInstructions: schoolSettings.feeBankInstructions,
      paymentWhatsAppNumber: schoolSettings.paymentWhatsAppNumber,
      allowOnlinePayments: schoolSettings.allowOnlinePayments,
    })
    .from(schoolSettings)
    .limit(1);
  if (!row) throw new NotFoundError('School settings');
  return row;
}
