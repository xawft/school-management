import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { retryInvoiceGenerationBatch } from '@/services/finance/invoices.service';

export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const result = await retryInvoiceGenerationBatch(
      auth,
      context.params.id,
      getClientIp(request),
    );
    return successResponse(result, { message: 'Batch retry processed' });
  } catch (error) {
    return errorResponse(error);
  }
}
