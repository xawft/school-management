import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { listPaymentReversals } from '@/services/finance/payments.service';

export async function GET(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const reversals = await listPaymentReversals(auth, context.params.id);
    return successResponse(reversals);
  } catch (error) {
    return errorResponse(error);
  }
}
