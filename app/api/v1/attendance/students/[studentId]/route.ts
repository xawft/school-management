import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { listStudentAttendance } from '@/services/academics/attendance.service';

export async function GET(
  request: NextRequest,
  context: { params: { studentId: string } },
) {
  try {
    const auth = await requireAuth();
    const records = await listStudentAttendance(auth, context.params.studentId);
    return successResponse(records);
  } catch (error) {
    return errorResponse(error);
  }
}
