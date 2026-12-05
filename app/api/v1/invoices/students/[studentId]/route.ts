import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { listStudentInvoices } from '@/services/finance/invoices.service';

export async function GET(
  request: NextRequest,
  context: { params: { studentId: string } },
) {
  try {
    const auth = await requireAuth();
    const invoices = await listStudentInvoices(auth, context.params.studentId);
    return successResponse(invoices);
  } catch (error) {
    return errorResponse(error);
  }
}
