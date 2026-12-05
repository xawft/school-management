import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { verifyPaystackPayment } from '@/services/finance/paystack.service';

export async function GET(
  request: NextRequest,
  context: { params: { reference: string } },
) {
  try {
    await requireAuth();
    const result = await verifyPaystackPayment(context.params.reference, getClientIp(request));
    return successResponse(result, { message: 'Paystack transaction verified' });
  } catch (error) {
    return errorResponse(error);
  }
}
