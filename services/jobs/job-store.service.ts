import 'server-only';

import { and, asc, eq, lte, sql } from 'drizzle-orm';

import type {
  ClaimedJob,
  DurableJobStore,
  EnqueueJobInput,
} from '@/providers/jobs/job-queue.contract';
import { db } from '@/db';
import { jobs } from '@/db/schema';

/**
 * PostgreSQL-backed DurableJobStore over the V2.3 `jobs` table.
 *
 * The schema's job_status enum is PENDING | RUNNING | DONE | FAILED, so the
 * contract's COMPLETED state is stored as DONE. The lease/ownership check
 * constraint requires lockedAt + lockedBy while RUNNING and lockedBy NULL
 * otherwise, which claim/complete/retryOrFail maintain.
 */
export class PostgresJobStore implements DurableJobStore {
  async enqueue(
    input: EnqueueJobInput,
  ): Promise<{ id: string; deduplicated: boolean }> {
    const [inserted] = await db
      .insert(jobs)
      .values({
        type: input.type,
        payload: input.payload,
        runAt: input.runAt ?? new Date(),
        createdBy: input.createdBy ?? null,
        idempotencyKey: input.idempotencyKey,
        maxAttempts: input.maxAttempts ?? 8,
        status: 'PENDING',
      })
      .onConflictDoNothing({ target: jobs.idempotencyKey })
      .returning({ id: jobs.id });

    if (inserted) return { id: inserted.id, deduplicated: false };

    const [existing] = await db
      .select({ id: jobs.id })
      .from(jobs)
      .where(eq(jobs.idempotencyKey, input.idempotencyKey))
      .limit(1);

    return { id: existing!.id, deduplicated: true };
  }

  async claim(workerId: string, leaseSeconds: number): Promise<ClaimedJob | null> {
    return db.transaction(async (tx) => {
      // Recover expired leases first: any RUNNING row whose lease has lapsed
      // goes back to PENDING (attempts already counted).
      await tx
        .update(jobs)
        .set({ status: 'PENDING', lockedAt: null, lockedBy: null })
        .where(
          and(
            eq(jobs.status, 'RUNNING'),
            lte(jobs.lockedAt, new Date(Date.now() - leaseSeconds * 1000)),
          ),
        );

      const [candidate] = await tx
        .select({ id: jobs.id })
        .from(jobs)
        .where(and(eq(jobs.status, 'PENDING'), lte(jobs.runAt, new Date())))
        .orderBy(asc(jobs.runAt))
        .limit(1)
        .for('update', { skipLocked: true });

      if (!candidate) return null;

      const [claimed] = await tx
        .update(jobs)
        .set({
          status: 'RUNNING',
          lockedAt: new Date(),
          lockedBy: workerId,
          attempts: sql`${jobs.attempts} + 1`,
        })
        .where(and(eq(jobs.id, candidate.id), eq(jobs.status, 'PENDING')))
        .returning({
          id: jobs.id,
          type: jobs.type,
          payload: jobs.payload,
          attempts: jobs.attempts,
          maxAttempts: jobs.maxAttempts,
        });

      return (claimed as ClaimedJob | undefined) ?? null;
    });
  }

  async complete(
    jobId: string,
    workerId: string,
    result?: Record<string, unknown>,
  ): Promise<void> {
    const [row] = await db
      .update(jobs)
      .set({
        status: 'DONE',
        result: result ?? null,
        lockedAt: null,
        lockedBy: null,
        finishedAt: new Date(),
      })
      .where(and(eq(jobs.id, jobId), eq(jobs.lockedBy, workerId)))
      .returning({ id: jobs.id });

    if (!row) {
      throw new Error(`Job ${jobId} is not owned by worker ${workerId}`);
    }
  }

  async retryOrFail(
    jobId: string,
    workerId: string,
    error: string,
    retryAt: Date,
  ): Promise<void> {
    const [current] = await db
      .select({ attempts: jobs.attempts, maxAttempts: jobs.maxAttempts })
      .from(jobs)
      .where(and(eq(jobs.id, jobId), eq(jobs.lockedBy, workerId)))
      .limit(1);

    if (!current) {
      throw new Error(`Job ${jobId} is not owned by worker ${workerId}`);
    }

    if (current.attempts >= current.maxAttempts) {
      await db
        .update(jobs)
        .set({
          status: 'FAILED',
          lastError: error.slice(0, 2000),
          lockedAt: null,
          lockedBy: null,
          finishedAt: new Date(),
        })
        .where(and(eq(jobs.id, jobId), eq(jobs.lockedBy, workerId)));
      return;
    }

    await db
      .update(jobs)
      .set({
        status: 'PENDING',
        runAt: retryAt,
        lastError: error.slice(0, 2000),
        lockedAt: null,
        lockedBy: null,
      })
      .where(and(eq(jobs.id, jobId), eq(jobs.lockedBy, workerId)));
  }
}

let storeSingleton: PostgresJobStore | null = null;

export function getJobStore(): PostgresJobStore {
  if (!storeSingleton) storeSingleton = new PostgresJobStore();
  return storeSingleton;
}
