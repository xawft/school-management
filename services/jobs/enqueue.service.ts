import 'server-only';

import { getJobStore } from '@/services/jobs/job-store.service';
import type { EnqueueJobInput } from '@/providers/jobs/job-queue.contract';

/**
 * Single enqueue entry point for the application. Persist the intent in
 * PostgreSQL through the durable store; the worker picks it up on the next
 * tick (cron-triggered in serverless deployments).
 */
export async function enqueueJob(input: EnqueueJobInput) {
  const store = getJobStore();
  return store.enqueue(input);
}

export async function enqueueEmailBatchJob(batchId: string, runAt?: Date) {
  return enqueueJob({
    type: 'email.outbox',
    payload: { batchId },
    runAt,
    idempotencyKey: `email-outbox:${batchId}`,
  });
}
