import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { getInvoice } from '@/services/finance/invoices.service';

export async function GET(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const invoice = await getInvoice(auth, context.params.id);
    return successResponse(invoice.lines);
  } catch (error) {
    return errorResponse(error);
  }
}
