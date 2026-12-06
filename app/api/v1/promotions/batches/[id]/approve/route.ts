import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { approvePromotionBatch } from '@/services/academics/promotions.service';

export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const batch = await approvePromotionBatch(auth, context.params.id, getClientIp(request));
    return successResponse(batch, { message: 'Promotion batch approved' });
  } catch (error) {
    return errorResponse(error);
  }
}
