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
    return successResponse({
      invoiceNo: invoice.invoiceNo,
      studentName: invoice.studentName,
      regNo: invoice.regNo,
      status: invoice.status,
      dueDate: invoice.dueDate,
      lines: invoice.lines,
      chargedKobo: invoice.chargedKobo,
      allocatedKobo: invoice.allocatedKobo,
      balanceKobo: invoice.balanceKobo,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
