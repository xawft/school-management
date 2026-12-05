import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { createdResponse, errorResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { recordPaymentSchema } from '@/dtos/finance/finance.dto';
import { recordManualPayment } from '@/services/finance/payments.service';

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, recordPaymentSchema);
    const payment = await recordManualPayment(auth, dto, getClientIp(request));
    return createdResponse(payment, { message: 'Payment recorded' });
  } catch (error) {
    return errorResponse(error);
  }
}
