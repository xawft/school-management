import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { updateFeeStructureSchema } from '@/dtos/finance/finance.dto';
import { updateFeeStructure } from '@/services/finance/fees.service';

export async function PATCH(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, updateFeeStructureSchema);
    const structure = await updateFeeStructure(auth, context.params.id, dto, getClientIp(request));
    return successResponse(structure, { message: 'Fee structure updated' });
  } catch (error) {
    return errorResponse(error);
  }
}
