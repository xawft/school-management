import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { getPayment } from '@/services/finance/payments.service';

export async function GET(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const payment = await getPayment(auth, context.params.id);
    return successResponse({
      payment,
      receipt: {
        reference: payment.reference,
        receiptNo: payment.receiptNo,
        amountKobo: payment.amountKobo,
        method: payment.method,
        status: payment.status,
        paidAt: payment.paidAt,
        allocations: payment.allocations,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
