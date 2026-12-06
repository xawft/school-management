import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { approveClassResults } from '@/services/academics/results.service';

export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const approval = await approveClassResults(auth, context.params.id, getClientIp(request));
    return successResponse(approval, { message: 'Class results approved' });
  } catch (error) {
    return errorResponse(error);
  }
}
