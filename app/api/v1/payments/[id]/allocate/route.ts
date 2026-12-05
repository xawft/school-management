import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { allocatePaymentSchema } from '@/dtos/finance/finance.dto';
import { allocatePayment } from '@/services/finance/payments.service';

export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, allocatePaymentSchema);
    const result = await allocatePayment(
      auth,
      context.params.id,
      dto.allocations,
      getClientIp(request),
    );
    return successResponse(result, { message: 'Payment allocated' });
  } catch (error) {
    return errorResponse(error);
  }
}
