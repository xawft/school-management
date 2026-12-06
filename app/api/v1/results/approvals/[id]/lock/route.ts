import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { lockClassResults } from '@/services/academics/results.service';

export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const approval = await lockClassResults(auth, context.params.id, getClientIp(request));
    return successResponse(approval, { message: 'Class results locked and published' });
  } catch (error) {
    return errorResponse(error);
  }
}
