import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { updateBehaviourTraitSchema } from '@/dtos/grading/grading.dto';
import { updateBehaviourTrait } from '@/services/academics/grading.service';

export async function PATCH(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, updateBehaviourTraitSchema);
    const trait = await updateBehaviourTrait(auth, context.params.id, dto, getClientIp(request));
    return successResponse(trait, { message: 'Behaviour trait updated' });
  } catch (error) {
    return errorResponse(error);
  }
}
