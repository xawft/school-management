import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { createdResponse, errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { addGradeBoundarySchema } from '@/dtos/grading/grading.dto';
import { addGradeBoundary, listSchemeBoundaries } from '@/services/academics/grading.service';

export async function GET(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const boundaries = await listSchemeBoundaries(auth, context.params.id);
    return successResponse(boundaries);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, addGradeBoundarySchema);
    const boundary = await addGradeBoundary(auth, context.params.id, dto, getClientIp(request));
    return createdResponse(boundary, 'Grade boundary added');
  } catch (error) {
    return errorResponse(error);
  }
}
