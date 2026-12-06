import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { saveReportCommentsSchema } from '@/dtos/results/results.dto';
import { saveTermReportComments } from '@/services/academics/results.service';

export async function PUT(
  request: NextRequest,
  context: { params: { classId: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, saveReportCommentsSchema);
    const report = await saveTermReportComments(auth, dto, getClientIp(request));
    return successResponse(report, { message: 'Report comments saved' });
  } catch (error) {
    return errorResponse(error);
  }
}
