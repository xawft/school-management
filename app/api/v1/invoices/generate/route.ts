import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { createdResponse, errorResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { generateInvoicesSchema } from '@/dtos/finance/finance.dto';
import { generateInvoicesForFeeStructure } from '@/services/finance/invoices.service';

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, generateInvoicesSchema);
    const result = await generateInvoicesForFeeStructure(
      auth,
      dto.feeStructureId,
      {},
      getClientIp(request),
    );
    return createdResponse(result, { message: 'Invoice generation batch processed' });
  } catch (error) {
    return errorResponse(error);
  }
}
