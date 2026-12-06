import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { getResultSheet } from '@/services/academics/results.service';

export async function GET(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const sheet = await getResultSheet(auth, context.params.id);
    return successResponse(sheet);
  } catch (error) {
    return errorResponse(error);
  }
}
