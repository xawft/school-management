import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { createdResponse, errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { addFeeStructureItemSchema } from '@/dtos/finance/finance.dto';
import { addFeeStructureItem, getFeeStructure } from '@/services/finance/fees.service';

export async function GET(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const structure = await getFeeStructure(auth, context.params.id);
    return successResponse(structure.items ?? structure);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, addFeeStructureItemSchema);
    const item = await addFeeStructureItem(auth, context.params.id, {
      ...dto,
      isRequired: dto.isRequired ?? true,
      position: dto.position ?? 0,
    }, getClientIp(request));
    return createdResponse(item, 'Fee structure item added');
  } catch (error) {
    return errorResponse(error);
  }
}
