import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { listStudentPayments } from '@/services/finance/payments.service';

export async function GET(
  request: NextRequest,
  context: { params: { studentId: string } },
) {
  try {
    const auth = await requireAuth();
    const payments = await listStudentPayments(auth, context.params.studentId);
    return successResponse(payments);
  } catch (error) {
    return errorResponse(error);
  }
}
