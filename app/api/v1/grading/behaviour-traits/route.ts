import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { createdResponse, errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { createBehaviourTraitSchema } from '@/dtos/grading/grading.dto';
import { createBehaviourTrait, listBehaviourTraits } from '@/services/academics/grading.service';

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const traits = await listBehaviourTraits(auth);
    return successResponse(traits);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, createBehaviourTraitSchema);
    const trait = await createBehaviourTrait(auth, dto, getClientIp(request));
    return createdResponse(trait, 'Behaviour trait created');
  } catch (error) {
    return errorResponse(error);
  }
}
