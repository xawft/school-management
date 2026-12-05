import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { listInvoiceGenerationBatches } from '@/services/finance/invoices.service';

export async function GET() {
  try {
    const auth = await requireAuth();
    const batches = await listInvoiceGenerationBatches(auth);
    return successResponse(batches);
  } catch (error) {
    return errorResponse(error);
  }
}
