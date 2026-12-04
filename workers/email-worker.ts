import 'server-only';

import { processEmailOutbox } from '@/services/jobs/email-outbox.service';

/**
 * Email worker: drains due outbox messages. Invoked by the jobs tick route
 * (cron) or the job worker when a queued email job is claimed.
 */
export async function runEmailWorkerTick() {
  return processEmailOutbox(25);
}

