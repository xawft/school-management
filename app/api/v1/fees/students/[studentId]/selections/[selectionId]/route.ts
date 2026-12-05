import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { updateFeeSelectionSchema } from '@/dtos/finance/finance.dto';
import { updateStudentFeeSelection } from '@/services/finance/fees.service';

export async function PATCH(
  request: NextRequest,
  context: { params: { studentId: string; selectionId: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, updateFeeSelectionSchema);
    const selection = await updateStudentFeeSelection(
      auth,
      context.params.studentId,
      context.params.selectionId,
      dto,
      getClientIp(request),
    );
    return successResponse(selection, { message: 'Fee selection updated' });
  } catch (error) {
    return errorResponse(error);
  }
}
