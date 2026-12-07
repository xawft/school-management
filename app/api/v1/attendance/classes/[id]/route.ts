import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { listClassAttendance } from '@/services/academics/attendance.service';

export async function GET(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const sessions = await listClassAttendance(auth, context.params.id);
    return successResponse(sessions);
  } catch (error) {
    return errorResponse(error);
  }
}
