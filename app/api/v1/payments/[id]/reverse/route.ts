import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { reversePaymentSchema } from '@/dtos/finance/finance.dto';
import { reversePayment } from '@/services/finance/payments.service';

export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, reversePaymentSchema);
    const reversal = await reversePayment(
      auth,
      context.params.id,
      dto,
      getClientIp(request),
    );
    return successResponse(reversal, { message: 'Payment reversal recorded' });
  } catch (error) {
    return errorResponse(error);
  }
}
