import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { updateSheetEntrySchema } from '@/dtos/results/results.dto';
import { updateSheetEntry } from '@/services/academics/results.service';

export async function PATCH(
  request: NextRequest,
  context: { params: { id: string; entryId: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, updateSheetEntrySchema);
    const entry = await updateSheetEntry(
      auth,
      context.params.id,
      context.params.entryId,
      dto,
      getClientIp(request),
    );
    return successResponse(entry, { message: 'Score updated' });
  } catch (error) {
    return errorResponse(error);
  }
}
