import type { NextRequest } from 'next/server';

import { z } from 'zod';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { createdResponse, errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { createExpenseCategory, listExpenseCategories } from '@/services/finance/expenses.service';

const createCategorySchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(500).nullish(),
});

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const categories = await listExpenseCategories(auth);
    return successResponse(categories);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, createCategorySchema);
    const category = await createExpenseCategory(auth, dto, getClientIp(request));
    return createdResponse(category, 'Expense category created');
  } catch (error) {
    return errorResponse(error);
  }
}
