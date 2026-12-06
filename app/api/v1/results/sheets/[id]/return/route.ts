import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { returnSheetSchema } from '@/dtos/results/results.dto';
import { returnResultSheet } from '@/services/academics/results.service';

export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, returnSheetSchema);
    const sheet = await returnResultSheet(auth, context.params.id, dto, getClientIp(request));
    return successResponse(sheet, { message: 'Result sheet returned to teacher' });
  } catch (error) {
    return errorResponse(error);
  }
}
