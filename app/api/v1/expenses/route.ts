import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { createdResponse, errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { createExpenseSchema } from '@/dtos/finance/finance.dto';
import { createExpense, listExpenses } from '@/services/finance/expenses.service';

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const url = new URL(request.url);
    const page = Number(url.searchParams.get('page') ?? '1');
    const limit = Number(url.searchParams.get('limit') ?? '25');

    const result = await listExpenses(auth, {
      status: url.searchParams.get('status') ?? undefined,
      categoryId: url.searchParams.get('categoryId') ?? undefined,
      page: Number.isFinite(page) && page > 0 ? page : 1,
      limit: Number.isFinite(limit) && limit > 0 ? Math.min(limit, 100) : 25,
    });
    return successResponse(result.items, {
      meta: { total: result.total, page, limit },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, createExpenseSchema);
    const expense = await createExpense(auth, dto, getClientIp(request));
    return createdResponse(expense, { message: 'Expense recorded' });
  } catch (error) {
    return errorResponse(error);
  }
}
