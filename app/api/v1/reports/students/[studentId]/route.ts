import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { getStudentTermReport } from '@/services/academics/results.service';

export async function GET(
  request: NextRequest,
  context: { params: { studentId: string } },
) {
  try {
    const auth = await requireAuth();
    const url = new URL(request.url);
    const termId = url.searchParams.get('termId');
    if (!termId) {
      return successResponse(null, { message: 'termId query parameter is required', status: 400 });
    }
    const report = await getStudentTermReport(auth, context.params.studentId, termId);
    return successResponse(report);
  } catch (error) {
    return errorResponse(error);
  }
}
