import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { createdResponse, errorResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { createAttendanceSessionSchema } from '@/dtos/attendance/attendance.dto';
import { createAttendanceSession } from '@/services/academics/attendance.service';

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, createAttendanceSessionSchema);
    const session = await createAttendanceSession(auth, dto, getClientIp(request));
    return createdResponse(session, 'Attendance register created');
  } catch (error) {
    return errorResponse(error);
  }
}
