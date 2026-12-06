import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { createdResponse, errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { saveAttendanceEntriesSchema } from '@/dtos/attendance/attendance.dto';
import { listAttendanceEntries, saveAttendanceEntries } from '@/services/academics/attendance.service';

export async function GET(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const entries = await listAttendanceEntries(auth, context.params.id);
    return successResponse(entries);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, saveAttendanceEntriesSchema);
    const entries = dto.entries.map((e) => ({
      enrollmentId: e.enrollmentId,
      status: e.status,
      reason: e.reason ?? undefined,
      remarks: e.remarks ?? undefined,
    }));
    const result = await saveAttendanceEntries(auth, context.params.id, entries, getClientIp(request));
    return createdResponse(result, 'Attendance entries saved');
  } catch (error) {
    return errorResponse(error);
  }
}
