import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { updateFeeStructureItemSchema } from '@/dtos/finance/finance.dto';
import { deleteFeeStructureItem, updateFeeStructureItem } from '@/services/finance/fees.service';

export async function PATCH(
  request: NextRequest,
  context: { params: { id: string; itemId: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, updateFeeStructureItemSchema);
    const item = await updateFeeStructureItem(
      auth,
      context.params.id,
      context.params.itemId,
      dto,
      getClientIp(request),
    );
    return successResponse(item, { message: 'Fee structure item updated' });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: { id: string; itemId: string } },
) {
  try {
    const auth = await requireAuth();
    await deleteFeeStructureItem(
      auth,
      context.params.id,
      context.params.itemId,
      getClientIp(request),
    );
    return successResponse(null, { message: 'Fee structure item removed' });
  } catch (error) {
    return errorResponse(error);
  }
}
