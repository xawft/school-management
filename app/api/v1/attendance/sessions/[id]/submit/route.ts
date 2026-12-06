import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { submitAttendanceSession } from '@/services/academics/attendance.service';

export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const session = await submitAttendanceSession(auth, context.params.id, getClientIp(request));
    return successResponse(session, { message: 'Attendance register submitted' });
  } catch (error) {
    return errorResponse(error);
  }
}
