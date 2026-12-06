import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { listAttendanceQuerySchema } from '@/dtos/attendance/attendance.dto';
import { listAttendanceSessions } from '@/services/academics/attendance.service';

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const url = new URL(request.url);
    const query = listAttendanceQuerySchema.parse({
      classId: url.searchParams.get('classId') ?? undefined,
      termId: url.searchParams.get('termId') ?? undefined,
      dateFrom: url.searchParams.get('dateFrom') ?? undefined,
      dateTo: url.searchParams.get('dateTo') ?? undefined,
    });
    const page = Number(url.searchParams.get('page') ?? '1');
    const limit = Number(url.searchParams.get('limit') ?? '20');
    const result = await listAttendanceSessions(auth, {
      ...query,
      page: Number.isFinite(page) && page > 0 ? page : 1,
      limit: Number.isFinite(limit) && limit > 0 ? Math.min(limit, 100) : 20,
    });
    return successResponse(result.items, {
      meta: { total: result.total, page: page || 1, limit: limit || 20 },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
