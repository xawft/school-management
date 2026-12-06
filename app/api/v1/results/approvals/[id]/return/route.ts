import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { returnClassResultsSchema } from '@/dtos/results/results.dto';
import { returnClassResults } from '@/services/academics/results.service';

export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, returnClassResultsSchema);
    const approval = await returnClassResults(auth, context.params.id, dto, getClientIp(request));
    return successResponse(approval, { message: 'Class results returned' });
  } catch (error) {
    return errorResponse(error);
  }
}
