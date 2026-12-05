import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { createdResponse, errorResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { initiatePaystackSchema } from '@/dtos/finance/finance.dto';
import { initializePaystackPayment } from '@/services/finance/paystack.service';

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, initiatePaystackSchema);
    const result = await initializePaystackPayment(
      auth,
      {
        studentId: dto.studentId,
        amountKobo: dto.amountKobo,
        intendedAllocations: dto.intendedAllocations,
        callbackUrl: dto.callbackUrl,
      },
      getClientIp(request),
    );
    return createdResponse(result, { message: 'Paystack transaction initialized' });
  } catch (error) {
    return errorResponse(error);
  }
}
