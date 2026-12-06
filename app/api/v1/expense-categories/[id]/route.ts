import type { NextRequest } from 'next/server';

import { z } from 'zod';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { updateExpenseCategory } from '@/services/finance/expenses.service';

const updateCategorySchema = z.object({
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(500).nullish(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, updateCategorySchema);
    const category = await updateExpenseCategory(auth, context.params.id, dto, getClientIp(request));
    return successResponse(category, { message: 'Expense category updated' });
  } catch (error) {
    return errorResponse(error);
  }
}
