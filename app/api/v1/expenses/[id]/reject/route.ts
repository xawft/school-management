import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { expenseActionSchema } from '@/dtos/finance/finance.dto';
import { rejectExpense } from '@/services/finance/expenses.service';

export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, expenseActionSchema);
    const expense = await rejectExpense(auth, context.params.id, dto, getClientIp(request));
    return successResponse(expense, { message: 'Expense rejected' });
  } catch (error) {
    return errorResponse(error);
  }
}
