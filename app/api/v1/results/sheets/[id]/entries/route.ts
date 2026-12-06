import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { createdResponse, errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { saveSheetEntriesSchema } from '@/dtos/results/results.dto';
import { saveSheetEntries } from '@/services/academics/results.service';

export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, saveSheetEntriesSchema);
    const result = await saveSheetEntries(auth, context.params.id, dto.entries, getClientIp(request));
    return createdResponse(result, 'Scores saved');
  } catch (error) {
    return errorResponse(error);
  }
}
