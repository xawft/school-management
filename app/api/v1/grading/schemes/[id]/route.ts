import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { updateGradingSchemeSchema } from '@/dtos/grading/grading.dto';
import { getGradingScheme, updateGradingScheme } from '@/services/academics/grading.service';

export async function GET(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const scheme = await getGradingScheme(auth, context.params.id);
    return successResponse(scheme);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, updateGradingSchemeSchema);
    const scheme = await updateGradingScheme(auth, context.params.id, dto, getClientIp(request));
    return successResponse(scheme, { message: 'Grading scheme updated' });
  } catch (error) {
    return errorResponse(error);
  }
}
