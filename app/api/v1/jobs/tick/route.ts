import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { assertPermission, PERMISSIONS } from '@/common/guards/permissions';
import { errorResponse, successResponse } from '@/common/http/responses';
import { runWorkerLoop } from '@/workers/job-worker';

/**
 * Cron entry point for the durable job worker. A scheduled invocation (or an
 * administrator) triggers a bounded loop that claims and processes queued jobs.
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth();
    assertPermission(auth, PERMISSIONS.JOBS_MANAGE);

    const maxTicksParam = Number(request.nextUrl.searchParams.get('maxTicks') ?? '');
    const maxTicks =
      Number.isInteger(maxTicksParam) && maxTicksParam >= 1 && maxTicksParam <= 25
        ? maxTicksParam
        : 10;

    const totals = await runWorkerLoop(maxTicks);
    return successResponse(totals, { message: 'Job worker tick complete' });
  } catch (error) {
    return errorResponse(error);
  }
}
