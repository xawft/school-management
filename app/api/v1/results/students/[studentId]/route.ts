import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { getStudentResults } from '@/services/academics/results.service';

export async function GET(
  request: NextRequest,
  context: { params: { studentId: string } },
) {
  try {
    const auth = await requireAuth();
    const url = new URL(request.url);
    const results = await getStudentResults(auth, context.params.studentId, url.searchParams.get('termId') ?? undefined);
    return successResponse(results);
  } catch (error) {
    return errorResponse(error);
  }
}
