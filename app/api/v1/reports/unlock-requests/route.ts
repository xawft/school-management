import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { createdResponse, errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { unlockRequestSchema } from '@/dtos/results/results.dto';
import { listResultUnlockRequests, requestResultUnlock } from '@/services/academics/results.service';

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const url = new URL(request.url);
    const requests = await listResultUnlockRequests(auth, url.searchParams.get('status') ?? undefined);
    return successResponse(requests);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, unlockRequestSchema);
    const created = await requestResultUnlock(auth, dto, getClientIp(request));
    return createdResponse(created, 'Unlock request submitted');
  } catch (error) {
    return errorResponse(error);
  }
}
