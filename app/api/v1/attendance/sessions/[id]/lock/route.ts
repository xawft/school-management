import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { reopenAttendanceSession } from '@/services/academics/attendance.service';

/** Authorised correction workflow: reopens a submitted register (audited). */
export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const session = await reopenAttendanceSession(auth, context.params.id, getClientIp(request));
    return successResponse(session, { message: 'Attendance register reopened for correction' });
  } catch (error) {
    return errorResponse(error);
  }
}
