import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { getClassAttendanceSummary } from '@/services/academics/attendance.service';

export async function GET(
  request: NextRequest,
  context: { params: { classId: string } },
) {
  try {
    const auth = await requireAuth();
    const summary = await getClassAttendanceSummary(auth, context.params.classId);
    return successResponse(summary);
  } catch (error) {
    return errorResponse(error);
  }
}
