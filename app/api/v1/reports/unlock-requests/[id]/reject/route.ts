import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { resolveUnlockRequestSchema } from '@/dtos/results/results.dto';
import { resolveResultUnlockRequest } from '@/services/academics/results.service';

export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, resolveUnlockRequestSchema);
    const resolved = await resolveResultUnlockRequest(
      auth,
      context.params.id,
      'REJECTED',
      dto.note ?? null,
      getClientIp(request),
    );
    return successResponse(resolved, { message: 'Unlock request rejected' });
  } catch (error) {
    return errorResponse(error);
  }
}
