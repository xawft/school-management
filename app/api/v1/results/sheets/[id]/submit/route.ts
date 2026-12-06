import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { submitResultSheet } from '@/services/academics/results.service';

export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const sheet = await submitResultSheet(auth, context.params.id, getClientIp(request));
    return successResponse(sheet, { message: 'Result sheet submitted for review' });
  } catch (error) {
    return errorResponse(error);
  }
}
