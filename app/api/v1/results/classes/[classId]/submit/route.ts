import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { submitClassResultsSchema } from '@/dtos/results/results.dto';
import { submitClassResults } from '@/services/academics/results.service';

export async function POST(
  request: NextRequest,
  context: { params: { classId: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, submitClassResultsSchema);
    const approval = await submitClassResults(auth, context.params.classId, dto.termId, getClientIp(request));
    return successResponse(approval, { message: 'Class results submitted for approval' });
  } catch (error) {
    return errorResponse(error);
  }
}
