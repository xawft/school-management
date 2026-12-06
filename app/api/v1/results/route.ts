import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { listResultSheets } from '@/services/academics/results.service';

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const url = new URL(request.url);
    const sheets = await listResultSheets(auth, {
      termId: url.searchParams.get('termId') ?? undefined,
      classId: url.searchParams.get('classId') ?? undefined,
      status: url.searchParams.get('status') ?? undefined,
    });
    return successResponse(sheets);
  } catch (error) {
    return errorResponse(error);
  }
}
