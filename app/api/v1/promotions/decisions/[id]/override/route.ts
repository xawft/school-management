import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { overridePromotionDecisionSchema } from '@/dtos/promotions/promotions.dto';
import { overridePromotionDecision } from '@/services/academics/promotions.service';

export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, overridePromotionDecisionSchema);
    const decision = await overridePromotionDecision(auth, context.params.id, dto, getClientIp(request));
    return successResponse(decision, { message: 'Promotion decision overridden' });
  } catch (error) {
    return errorResponse(error);
  }
}
