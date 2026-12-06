import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { listClassTermReports } from '@/services/academics/results.service';

/**
 * Export/print-friendly payload for a class term report. Same data as the
 * on-screen report list, in a flat shape suitable for PDF/HTML rendering.
 */
export async function GET(
  request: NextRequest,
  context: { params: { classId: string } },
) {
  try {
    const auth = await requireAuth();
    const url = new URL(request.url);
    const termId = url.searchParams.get('termId');
    if (!termId) {
      return successResponse(null, { message: 'termId query parameter is required', status: 400 });
    }
    const reports = await listClassTermReports(auth, context.params.classId, termId);
    return successResponse({ classId: context.params.classId, termId, reports });
  } catch (error) {
    return errorResponse(error);
  }
}
