import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { calculatePromotionBatch } from '@/services/academics/promotions.service';

export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const batch = await calculatePromotionBatch(auth, context.params.id, getClientIp(request));
    return successResponse(batch, { message: 'Promotion decisions calculated' });
  } catch (error) {
    return errorResponse(error);
  }
}
