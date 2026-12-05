import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { createdResponse, errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { createFeeItemSchema, updateFeeItemSchema } from '@/dtos/finance/finance.dto';
import { createFeeItem, listFeeItems, updateFeeItem } from '@/services/finance/fees.service';

export async function GET() {
  try {
    const auth = await requireAuth();
    const items = await listFeeItems(auth);
    return successResponse(items);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, createFeeItemSchema);
    const item = await createFeeItem(auth, dto, getClientIp(request));
    return createdResponse(item, { message: 'Fee item created' });
  } catch (error) {
    return errorResponse(error);
  }
}
