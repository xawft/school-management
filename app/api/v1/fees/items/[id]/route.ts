import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { updateFeeItemSchema } from '@/dtos/finance/finance.dto';
import { deleteFeeItem, updateFeeItem } from '@/services/finance/fees.service';

export async function PATCH(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, updateFeeItemSchema);
    const item = await updateFeeItem(auth, context.params.id, dto, getClientIp(request));
    return successResponse(item, { message: 'Fee item updated' });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    await deleteFeeItem(auth, context.params.id, getClientIp(request));
    return successResponse(null, { message: 'Fee item deleted' });
  } catch (error) {
    return errorResponse(error);
  }
}
