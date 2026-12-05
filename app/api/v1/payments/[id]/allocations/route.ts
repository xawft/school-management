import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { listPaymentAllocations } from '@/services/finance/payments.service';

export async function GET(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const allocations = await listPaymentAllocations(auth, context.params.id);
    return successResponse(allocations);
  } catch (error) {
    return errorResponse(error);
  }
}
