import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { executePromotionBatch } from '@/services/academics/promotions.service';

export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const batch = await executePromotionBatch(auth, context.params.id, getClientIp(request));
    return successResponse(batch, { message: 'Promotion batch executed' });
  } catch (error) {
    return errorResponse(error);
  }
}
