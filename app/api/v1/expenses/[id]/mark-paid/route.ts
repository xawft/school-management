import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { markExpensePaid } from '@/services/finance/expenses.service';

export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const expense = await markExpensePaid(auth, context.params.id, getClientIp(request));
    return successResponse(expense, { message: 'Expense marked as paid' });
  } catch (error) {
    return errorResponse(error);
  }
}
