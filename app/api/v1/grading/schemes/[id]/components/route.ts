import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { createdResponse, errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { addAssessmentComponentSchema } from '@/dtos/grading/grading.dto';
import { addAssessmentComponent, listSchemeComponents } from '@/services/academics/grading.service';

export async function GET(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const components = await listSchemeComponents(auth, context.params.id);
    return successResponse(components);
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
    const dto = await parseJsonBody(request, addAssessmentComponentSchema);
    const component = await addAssessmentComponent(auth, context.params.id, dto, getClientIp(request));
    return createdResponse(component, 'Assessment component added');
  } catch (error) {
    return errorResponse(error);
  }
}
