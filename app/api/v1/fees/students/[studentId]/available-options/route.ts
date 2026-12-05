import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { listStudentFeeOptions } from '@/services/finance/fees.service';

export async function GET(
  request: NextRequest,
  context: { params: { studentId: string } },
) {
  try {
    const auth = await requireAuth();
    const options = await listStudentFeeOptions(auth, context.params.studentId);
    return successResponse(options);
  } catch (error) {
    return errorResponse(error);
  }
}
