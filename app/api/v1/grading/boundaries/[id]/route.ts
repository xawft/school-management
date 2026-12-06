import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { deleteGradeBoundary } from '@/services/academics/grading.service';

export async function DELETE(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    await deleteGradeBoundary(auth, context.params.id, getClientIp(request));
    return successResponse(null, { message: 'Grade boundary deleted' });
  } catch (error) {
    return errorResponse(error);
  }
}
