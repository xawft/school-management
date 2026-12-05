import 'server-only';

import { and, asc, eq, inArray, lte, sql } from 'drizzle-orm';

import { BrevoEmailProvider } from '@/providers/email/brevo.provider';
import { NotFoundError, BadRequestError } from '@/common/errors/api-error';
import type { AuthenticatedUser } from '@/common/auth/session';
import { assertPermission, PERMISSIONS } from '@/common/guards/permissions';
import { writeAudit } from '@/common/audit/audit';
import { db } from '@/db';
import {
  emailBatches,
  emailOutbox,
  emailQuota,
  parents,
  enrollments,
  studentGuardians,
  students,
} from '@/db/schema';

const BREVO_PROVIDER = 'brevo';
const MAX_ATTEMPTS = 5;

let brevoSingleton: BrevoEmailProvider | null = null;
function brevo(): BrevoEmailProvider {
  if (!brevoSingleton) brevoSingleton = new BrevoEmailProvider();
  return brevoSingleton;
}

export type EmailAudience = 'ALL_PARENTS' | 'CLASS' | 'PARENT';

async function resolveAudience(
  audience: EmailAudience,
  opts: { classId?: string | null; parentId?: string | null },
): Promise<Array<{ email: string; name: string }>> {
  const base = {
    email: parents.email,
    firstName: parents.firstName,
    lastName: parents.lastName,
  };
  const nameSql = sql<string>`COALESCE(${base.firstName}, '') || ' ' || COALESCE(${base.lastName}, '')`;

  if (audience === 'PARENT') {
    if (!opts.parentId) throw new BadRequestError('A parent must be selected.');
    return db
      .select({ email: base.email, name: nameSql })
      .from(parents)
      .where(
        and(
          eq(parents.id, opts.parentId),
          eq(parents.emailInvalid, false),
          sql`${base.email} IS NOT NULL`,
        ),
      )
      .then((rows) => rows.map((r) => ({ email: r.email as string, name: r.name })));
  }

  if (audience === 'CLASS') {
    if (!opts.classId) throw new BadRequestError('A class must be selected.');
    return db
      .selectDistinct({
        email: base.email,
        name: nameSql,
      })
      .from(studentGuardians)
      .innerJoin(parents, eq(studentGuardians.parentId, parents.id))
      .innerJoin(students, eq(studentGuardians.studentId, students.id))
      .innerJoin(
        enrollments,
        and(eq(enrollments.studentId, students.id), eq(enrollments.classId, opts.classId)),
      )
      .where(
        and(
          eq(parents.emailInvalid, false),
          eq(studentGuardians.canReceiveNotifications, true),
          sql`${base.email} IS NOT NULL`,
        ),
      )
      .then((rows) => rows.map((r) => ({ email: r.email as string, name: r.name })));
  }

  return db
    .select({ email: base.email, name: nameSql })
    .from(parents)
    .where(and(eq(parents.emailInvalid, false), sql`${base.email} IS NOT NULL`))
    .then((rows) => rows.map((r) => ({ email: r.email as string, name: r.name })));
}

export async function createEmailBatch(
  auth: AuthenticatedUser,
  input: {
    subject: string;
    bodyHtml: string;
    bodyText?: string | null;
    audience: EmailAudience;
    classId?: string | null;
    parentId?: string | null;
    scheduledFor?: Date | null;
    replyTo?: string | null;
  },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.COMMUNICATIONS_MANAGE);

  const recipients = await resolveAudience(input.audience, {
    classId: input.classId,
    parentId: input.parentId,
  });

  const batch = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(emailBatches)
      .values({
        subject: input.subject,
        bodyHtml: input.bodyHtml,
        bodyText: input.bodyText ?? null,
        audience: input.audience,
        audienceClassId: input.audience === 'CLASS' ? input.classId! : null,
        audienceParentId: input.audience === 'PARENT' ? input.parentId! : null,
        createdBy: auth.userId,
        replyTo: input.replyTo ?? null,
        status: 'PENDING',
        total: recipients.length,
        scheduledFor: input.scheduledFor ?? null,
      })
      .returning();

    if (recipients.length > 0) {
      await tx
        .insert(emailOutbox)
        .values(
          recipients.map((r) => ({
            batchId: created!.id,
            toEmail: r.email,
            toName: r.name,
            status: 'PENDING' as const,
          })),
        )
        .onConflictDoNothing();
    }

    return created!;
  });

  await writeAudit({
    actorId: auth.userId,
    action: 'EMAIL_BATCH_CREATED',
    entityType: 'email_batches',
    entityId: batch.id,
    newValue: { subject: input.subject, audience: input.audience, total: recipients.length },
    ip,
  });

  return batch;
}

export async function cancelEmailBatch(auth: AuthenticatedUser, id: string, ip: string | null) {
  assertPermission(auth, PERMISSIONS.COMMUNICATIONS_MANAGE);

  const [batch] = await db.select().from(emailBatches).where(eq(emailBatches.id, id)).limit(1);
  if (!batch) throw new NotFoundError('Email batch');
  if (batch.status === 'COMPLETED' || batch.status === 'CANCELLED') {
    throw new BadRequestError('This email batch can no longer be cancelled.');
  }

  await db.transaction(async (tx) => {
    await tx
      .update(emailOutbox)
      .set({ status: 'CANCELLED' })
      .where(and(eq(emailOutbox.batchId, id), inArray(emailOutbox.status, ['PENDING', 'FAILED'])));
    await tx
      .update(emailBatches)
      .set({ status: 'CANCELLED', completedAt: new Date() })
      .where(eq(emailBatches.id, id));
  });

  await writeAudit({
    actorId: auth.userId,
    action: 'EMAIL_BATCH_CANCELLED',
    entityType: 'email_batches',
    entityId: id,
    ip,
  });
}

async function consumeQuota(count: number): Promise<boolean> {
  const day = new Date().toISOString().slice(0, 10);
  const capResult = await db.execute(
    sql`SELECT daily_bulk_email_cap FROM school_settings WHERE singleton_key = 1`,
  );
  const capRows = capResult as unknown as { rows: Array<{ daily_bulk_email_cap: number | null }> };
  const cap = capRows.rows[0]?.daily_bulk_email_cap ?? 250;

  await db
    .insert(emailQuota)
    .values({ provider: BREVO_PROVIDER, day, sentCount: 0 })
    .onConflictDoNothing();

  const updated = await db
    .update(emailQuota)
    .set({ sentCount: sql`${emailQuota.sentCount} + ${count}` })
    .where(
      and(
        eq(emailQuota.provider, BREVO_PROVIDER),
        eq(emailQuota.day, day),
        sql`${emailQuota.sentCount} + ${count} <= ${cap}`,
      ),
    )
    .returning({ sentCount: emailQuota.sentCount });

  return updated.length > 0;
}

/**
 * Processes due outbox messages. Called by the email worker (or a cron
 * trigger); each message is sent individually through Brevo with bounded
 * retries. In-app notifications are never touched here — a failed email
 * must not erase the notification.
 */
export async function processEmailOutbox(limit = 25): Promise<{ sent: number; failed: number; paused: boolean }> {
  const now = new Date();
  let sent = 0;
  let failed = 0;
  let paused = false;

  const due = await db
    .select({
      id: emailOutbox.id,
      toEmail: emailOutbox.toEmail,
      toName: emailOutbox.toName,
      attempts: emailOutbox.attempts,
      subject: emailBatches.subject,
      bodyHtml: emailBatches.bodyHtml,
      batchId: emailOutbox.batchId,
    })
    .from(emailOutbox)
    .innerJoin(emailBatches, eq(emailOutbox.batchId, emailBatches.id))
    .where(
      and(
        eq(emailOutbox.status, 'PENDING'),
        lte(emailOutbox.nextAttemptAt, now),
        lte(emailBatches.scheduledFor, now),
      ),
    )
    .orderBy(asc(emailOutbox.nextAttemptAt))
    .limit(limit);

  for (const message of due) {
    const [locked] = await db
      .update(emailOutbox)
      .set({ status: 'SENDING', lockedAt: new Date() })
      .where(and(eq(emailOutbox.id, message.id), eq(emailOutbox.status, 'PENDING')))
      .returning({ id: emailOutbox.id });
    if (!locked) continue;

    const allowed = await consumeQuota(1);
    if (!allowed) {
      await db
        .update(emailOutbox)
        .set({ status: 'PENDING', lockedAt: null, nextAttemptAt: new Date(Date.now() + 3600_000) })
        .where(eq(emailOutbox.id, message.id));
      paused = true;
      break;
    }

    try {
      const { messageId } = await brevo().sendTemplate({
        to: message.toEmail,
        templateId: Number(process.env.BREVO_NOTIFICATION_TEMPLATE_ID ?? 1),
        params: { subject: message.subject, bodyHtml: message.bodyHtml },
        tags: ['school-management'],
        idempotencyKey: `outbox:${message.id}`,
      });

      await db
        .update(emailOutbox)
        .set({ status: 'SENT', messageId, provider: BREVO_PROVIDER, sentAt: new Date(), lastError: null, lockedAt: null })
        .where(eq(emailOutbox.id, message.id));
      sent += 1;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown email error';
      const retryable = !(error instanceof Error) || 'retryable' in error ? true : false;
      const nextAttempt = message.attempts + 1;

      if (retryable && nextAttempt < MAX_ATTEMPTS) {
        await db
          .update(emailOutbox)
          .set({
            status: 'PENDING',
            attempts: nextAttempt,
            lastError: errorMessage.slice(0, 2000),
            lockedAt: null,
            nextAttemptAt: new Date(Date.now() + Math.min(2 ** nextAttempt * 60_000, 3600_000)),
          })
          .where(eq(emailOutbox.id, message.id));
      } else {
        await db
          .update(emailOutbox)
          .set({
            status: 'FAILED',
            attempts: nextAttempt,
            lastError: errorMessage.slice(0, 2000),
            lockedAt: null,
          })
          .where(eq(emailOutbox.id, message.id));
        failed += 1;
      }
    }
  }

  if (sent > 0 || failed > 0) {
    await db.execute(
      sql`UPDATE email_batches SET status = CASE
            WHEN EXISTS (SELECT 1 FROM email_outbox o WHERE o.batch_id = email_batches.id AND o.status IN ('PENDING','SENDING')) THEN 'PROCESSING'
            WHEN EXISTS (SELECT 1 FROM email_outbox o WHERE o.batch_id = email_batches.id AND o.status = 'FAILED') THEN 'FAILED'
            ELSE 'COMPLETED' END,
          completed_at = CASE
            WHEN EXISTS (SELECT 1 FROM email_outbox o WHERE o.batch_id = email_batches.id AND o.status IN ('PENDING','SENDING')) THEN NULL
            ELSE now() END`,
    );
  }

  return { sent, failed, paused };
}
