import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { createdResponse, errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { createFeeSelectionSchema } from '@/dtos/finance/finance.dto';
import {
  createStudentFeeSelection,
  listStudentFeeSelections,
} from '@/services/finance/fees.service';

export async function GET(
  request: NextRequest,
  context: { params: { studentId: string } },
) {
  try {
    const auth = await requireAuth();
    const selections = await listStudentFeeSelections(auth, context.params.studentId);
    return successResponse(selections);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: { studentId: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, createFeeSelectionSchema);
    const selection = await createStudentFeeSelection(
      auth,
      context.params.studentId,
      dto,
      getClientIp(request),
    );
    return createdResponse(selection, { message: 'Fee selection created' });
  } catch (error) {
    return errorResponse(error);
  }
}
