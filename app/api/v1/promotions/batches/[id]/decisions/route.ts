import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { getPromotionBatch } from '@/services/academics/promotions.service';

export async function GET(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const batch = await getPromotionBatch(auth, context.params.id);
    return successResponse(batch);
  } catch (error) {
    return errorResponse(error);
  }
}
