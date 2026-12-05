import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { getStudentBalance } from '@/services/finance/payments.service';

export async function GET(
  request: NextRequest,
  context: { params: { studentId: string } },
) {
  try {
    const auth = await requireAuth();
    const balance = await getStudentBalance(auth, context.params.studentId);
    return successResponse(balance);
  } catch (error) {
    return errorResponse(error);
  }
}
