import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { getAttendanceSession, listAttendanceEntries } from '@/services/academics/attendance.service';

export async function GET(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const url = new URL(request.url);
    if (url.searchParams.get('include') === 'entries') {
      const session = await getAttendanceSession(auth, context.params.id);
      const entries = await listAttendanceEntries(auth, context.params.id);
      return successResponse({ ...session, entries });
    }
    const session = await getAttendanceSession(auth, context.params.id);
    return successResponse(session);
  } catch (error) {
    return errorResponse(error);
  }
}
