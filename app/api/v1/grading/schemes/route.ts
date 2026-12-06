import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { createdResponse, errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { createGradingSchemeSchema } from '@/dtos/grading/grading.dto';
import { createGradingScheme, listGradingSchemes } from '@/services/academics/grading.service';

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const schemes = await listGradingSchemes(auth);
    return successResponse(schemes);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, createGradingSchemeSchema);
    const scheme = await createGradingScheme(auth, dto, getClientIp(request));
    return createdResponse(scheme, 'Grading scheme created');
  } catch (error) {
    return errorResponse(error);
  }
}
