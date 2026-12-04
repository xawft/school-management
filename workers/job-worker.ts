import 'server-only';

import { randomUUID } from 'node:crypto';

import { getJobStore } from '@/services/jobs/job-store.service';
import { processEmailOutbox } from '@/services/jobs/email-outbox.service';

/**
 * Processes one claimed job. Each handler must be idempotent: jobs may be
 * retried after a lease expiry even when the work already succeeded.
 */
async function handleJob(type: string, payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  switch (type) {
    case 'email.outbox':
      return processEmailOutbox(25);

    case 'communication.send':
      return processEmailOutbox(50);

    case 'invoice.generate':
      // Invoice generation for a fee structure is driven synchronously through
      // invoices.service (batch + items); a queued job re-runs only FAILED
      // items via the retry path.
      return { skipped: true, reason: 'Use invoice generation batches endpoint' };

    default:
      return { skipped: true, reason: `No handler for job type ${type}` };
  }
}

/**
 * Claims and runs a single job. Deployment strategy: serverless platforms call
 * this through a cron-triggered route (POST /api/v1/jobs/tick); a long-running
 * node process may loop it.
 */
export async function runJobWorkerTick(): Promise<{
  processed: number;
  completed: number;
  failed: number;
}> {
  const store = getJobStore();
  const workerId = `${process.pid}-${randomUUID().slice(0, 8)}`;

  const job = await store.claim(workerId, 60);
  if (!job) return { processed: 0, completed: 0, failed: 0 };

  try {
    const result = await handleJob(job.type, job.payload);
    await store.complete(job.id, workerId, result);
    return { processed: 1, completed: 1, failed: 0 };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown worker error';
    const retryAt = new Date(Date.now() + Math.min(2 ** job.attempts * 60_000, 1800_000));
    await store.retryOrFail(job.id, workerId, message, retryAt);
    return { processed: 1, completed: 0, failed: 1 };
  }
}

/** Convenience used by tests and the jobs tick route. */
export async function runWorkerLoop(maxTicks: number) {
  const totals = { processed: 0, completed: 0, failed: 0 };
  for (let i = 0; i < maxTicks; i += 1) {
    const tick = await runJobWorkerTick();
    if (tick.processed === 0) break;
    totals.processed += tick.processed;
    totals.completed += tick.completed;
    totals.failed += tick.failed;
  }
  return totals;
}
