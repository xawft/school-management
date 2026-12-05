import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { getFinancialSummaryForStudent } from '@/services/finance/finance-summary.service';

export async function GET(
  request: NextRequest,
  context: { params: { studentId: string } },
) {
  try {
    const auth = await requireAuth();
    const summary = await getFinancialSummaryForStudent(auth, context.params.studentId);
    return successResponse(summary);
  } catch (error) {
    return errorResponse(error);
  }
}
