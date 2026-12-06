import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { updateExpenseSchema } from '@/dtos/finance/finance.dto';
import { getExpense, updateExpense } from '@/services/finance/expenses.service';

export async function GET(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const expense = await getExpense(auth, context.params.id);
    return successResponse(expense);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, updateExpenseSchema);
    const expense = await updateExpense(auth, context.params.id, dto, getClientIp(request));
    return successResponse(expense, { message: 'Expense updated' });
  } catch (error) {
    return errorResponse(error);
  }
}
