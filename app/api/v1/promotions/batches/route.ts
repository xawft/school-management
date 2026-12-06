import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { createdResponse, errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { createPromotionBatchSchema } from '@/dtos/promotions/promotions.dto';
import { createPromotionBatch, listPromotionBatches } from '@/services/academics/promotions.service';

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const batches = await listPromotionBatches(auth);
    return successResponse(batches);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, createPromotionBatchSchema);
    const batch = await createPromotionBatch(auth, dto, getClientIp(request));
    return createdResponse(batch, 'Promotion batch created');
  } catch (error) {
    return errorResponse(error);
  }
}
