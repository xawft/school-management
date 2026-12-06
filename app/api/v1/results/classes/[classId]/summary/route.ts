import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { getClassResultSummary } from '@/services/academics/results.service';

export async function GET(
  request: NextRequest,
  context: { params: { classId: string } },
) {
  try {
    const auth = await requireAuth();
    const url = new URL(request.url);
    const termId = url.searchParams.get('termId');
    if (!termId) {
      return successResponse(null, { message: 'termId query parameter is required', status: 400 });
    }
    const summary = await getClassResultSummary(auth, context.params.classId, termId);
    return successResponse(summary);
  } catch (error) {
    return errorResponse(error);
  }
}
