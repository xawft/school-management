import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { listNotifications } from '@/services/communications/communications.service';

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const limitParam = Number(request.nextUrl.searchParams.get('limit') ?? '');
    const limit =
      Number.isInteger(limitParam) && limitParam >= 1 && limitParam <= 100
        ? limitParam
        : 50;
    const items = await listNotifications(auth, limit);
    return successResponse(items);
  } catch (error) {
    return errorResponse(error);
  }
}
