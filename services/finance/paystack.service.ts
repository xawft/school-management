import 'server-only';

import { and, eq, sql } from 'drizzle-orm';

import { writeAudit } from '@/common/audit/audit';
import { BadRequestError, NotFoundError } from '@/common/errors/api-error';
import type { AuthenticatedUser } from '@/common/auth/session';
import { assertPermission, PERMISSIONS } from '@/common/guards/permissions';
import { db } from '@/db';
import {
  enrollments,
  invoices,
  parents,
  payments,
  schoolSettings,
  students,
  webhookEvents,
} from '@/db/schema';
import { nextCounterValue } from '@/common/utils/counters';
import { PaystackProvider } from '@/providers/payment/paystack.provider';
import { assertStudentFinancialsVisible } from './finance-guards.service';

const paystack = new PaystackProvider();

export interface PaystackInitResult {
  authorizationUrl: string;
  accessCode: string;
  reference: string;
}

/** Paystack is disabled by default; new initiations are rejected while OFF. */
export async function initializePaystackPayment(
  auth: AuthenticatedUser,
  input: {
    studentId: string;
    amountKobo: number;
    intendedAllocations: Array<{ invoiceId: string; amountKobo: number }>;
    callbackUrl?: string;
  },
  ip: string | null,
): Promise<PaystackInitResult> {
  const [settings] = await db
    .select({ allowOnlinePayments: schoolSettings.allowOnlinePayments })
    .from(schoolSettings)
    .limit(1);

  if (!settings?.allowOnlinePayments) {
    throw new BadRequestError(
      'Online payments are currently disabled. Please pay by cash or bank transfer instead.',
    );
  }

  await assertStudentFinancialsVisible(auth, input.studentId);

  const [student] = await db
    .select({
      id: students.id,
      firstName: students.firstName,
      lastName: students.lastName,
      userId: students.userId,
      parentUserId: parents.userId,
    })
    .from(students)
    .leftJoin(studentGuardiansJoin, sql`${studentGuardiansJoin.studentId} = ${students.id}`)
    .leftJoin(parents, sql`${parents.id} = ${studentGuardiansJoin.parentId}`)
    .where(eq(students.id, input.studentId))
    .limit(1);
  if (!student) throw new NotFoundError('Student');

  const email = auth.email ?? `${auth.userId}@noreply.school.local`;
  const reference = `PSK-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const callbackUrl = input.callbackUrl ?? `${process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'}/payments/callback`;

  const result = await paystack.initialize({
    email,
    amountKobo: input.amountKobo,
    reference,
    callbackUrl,
    metadata: { studentId: input.studentId },
  });

  await db.insert(payments).values({
    payerParentId: student.parentUserId ?? null,
    method: 'PAYSTACK',
    status: 'PENDING',
    amountKobo: input.amountKobo,
    reference,
    intendedAllocations: input.intendedAllocations,
    initiatedBy: auth.userId,
  });

  await writeAudit({
    actorId: auth.userId,
    action: 'PAYSTACK_INITIALIZED',
    entityType: 'payments',
    entityId: reference,
    newValue: { amountKobo: input.amountKobo, studentId: input.studentId },
    ip,
  });

  return result;
}

// Small alias so the join below reads clearly.
import { studentGuardians } from '@/db/schema';
const studentGuardiansJoin = studentGuardians;

/**
 * Verifies a Paystack reference server-side and posts the payment if it is
 * genuinely successful. Safe to call repeatedly (idempotent by reference).
 */
export async function verifyPaystackPayment(reference: string, ip: string | null) {
  const [pending] = await db
    .select()
    .from(payments)
    .where(eq(payments.reference, reference))
    .limit(1);
  if (!pending) throw new NotFoundError('Payment');

  if (pending.status === 'SUCCESS' || pending.status === 'PARTIALLY_REVERSED') {
    return { payment: pending, alreadyProcessed: true as const };
  }

  const verified = await paystack.verify(reference);

  if (verified.status !== 'success') {
    await db
      .update(payments)
      .set({ status: 'FAILED', gatewayResponse: verified.status, updatedAt: new Date() })
      .where(eq(payments.id, pending.id));
    throw new BadRequestError(`The transaction has not been successful (status: ${verified.status}).`);
  }

  if (verified.currency !== 'NGN') {
    throw new BadRequestError('Unexpected currency for this transaction.');
  }

  if (verified.amountKobo !== pending.amountKobo) {
    throw new BadRequestError(
      'The verified amount does not match the initiated transaction. Contact the bursar.',
    );
  }

  const posted = await db.transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(payments)
      .where(eq(payments.id, pending.id))
      .for('update');

    if (!locked || locked.status === 'SUCCESS' || locked.status === 'PARTIALLY_REVERSED') {
      return { id: locked!.id, alreadyProcessed: true };
    }

    const [updated] = await tx
      .update(payments)
      .set({
        status: 'SUCCESS',
        paidAt: verified.paidAt ? new Date(verified.paidAt) : new Date(),
        paystackTransactionId: verified.gatewayTransactionId,
        paystackChannel: verified.channel,
        gatewayResponse: verified.status,
        rawPayload: verified as unknown as Record<string, unknown>,
        updatedAt: new Date(),
      })
      .where(eq(payments.id, pending.id))
      .returning();

    return { id: updated!.id, alreadyProcessed: false };
  });

  await writeAudit({
    actorId: null,
    action: 'PAYSTACK_VERIFIED',
    entityType: 'payments',
    entityId: pending.id,
    newValue: { reference, amountKobo: verified.amountKobo },
    ip,
  });

  return { payment: await getPaymentRow(posted.id), alreadyProcessed: posted.alreadyProcessed };
}

async function getPaymentRow(paymentId: string) {
  const [row] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
  return row!;
}

/* ---------------------------------------------------------------- */
/* Webhook processing                                               */
/* ---------------------------------------------------------------- */

export interface PaystackWebhookInput {
  rawBody: string | Uint8Array;
  signature: string | null | undefined;
}

/** Signature verification + idempotent event persistence + payment posting. */
export async function processPaystackWebhook(input: PaystackWebhookInput) {
  const isValid = paystack.verifyWebhookSignature(input.rawBody, input.signature);
  if (!isValid) {
    return { accepted: false as const, reason: 'invalid_signature' };
  }

  let event: { event?: string; data?: { reference?: string; id?: number | string } };
  try {
    const raw =
      typeof input.rawBody === 'string' ? input.rawBody : new TextDecoder().decode(input.rawBody);
    event = JSON.parse(raw);
  } catch {
    return { accepted: false as const, reason: 'invalid_json' };
  }

  if (event.event !== 'charge.success' || !event.data?.reference) {
    return { accepted: true as const, reason: 'ignored_event_type' };
  }

  const eventKey = `paystack:charge.success:${event.data.reference}`;
  const inserted = await db
    .insert(webhookEvents)
    .values({
      provider: 'paystack',
      eventKey,
      eventType: event.event,
      payload: event as unknown as Record<string, unknown>,
    })
    .onConflictDoNothing({ target: webhookEvents.eventKey })
    .returning();

  if (inserted.length === 0) {
    return { accepted: true as const, reason: 'duplicate_event' };
  }

  const webhookEventId = inserted[0]!.id;

  try {
    await verifyPaystackPayment(event.data.reference, null);
    await db
      .update(webhookEvents)
      .set({ processedAt: new Date() })
      .where(eq(webhookEvents.id, webhookEventId));
    return { accepted: true as const, reason: 'processed' };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown webhook processing error';
    await db
      .update(webhookEvents)
      .set({ error: message })
      .where(eq(webhookEvents.id, webhookEventId));
    return { accepted: true as const, reason: 'processing_error', message };
  }
}
