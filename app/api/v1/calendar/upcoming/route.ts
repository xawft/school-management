import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { listUpcomingEvents } from '@/services/ops/calendar.service';

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const limitParam = Number(request.nextUrl.searchParams.get('limit') ?? '');
    const limit =
      Number.isInteger(limitParam) && limitParam >= 1 && limitParam <= 100
        ? limitParam
        : 20;
    const events = await listUpcomingEvents(auth, limit);
    return successResponse(events);
  } catch (error) {
    return errorResponse(error);
  }
}
