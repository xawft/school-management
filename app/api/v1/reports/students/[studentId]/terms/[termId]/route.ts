import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { getStudentTermReport } from '@/services/academics/results.service';

export async function GET(
  request: NextRequest,
  context: { params: { studentId: string; termId: string } },
) {
  try {
    const auth = await requireAuth();
    const report = await getStudentTermReport(auth, context.params.studentId, context.params.termId);
    return successResponse(report);
  } catch (error) {
    return errorResponse(error);
  }
}
