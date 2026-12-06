import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { listPromotionBatches } from '@/services/academics/promotions.service';

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const batches = await listPromotionBatches(auth);
    return successResponse(batches);
  } catch (error) {
    return errorResponse(error);
  }
}
