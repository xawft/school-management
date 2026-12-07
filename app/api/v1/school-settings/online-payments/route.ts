import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { updateOnlinePaymentsSchema } from '@/dtos/settings/settings.dto';
import { updateOnlinePayments } from '@/services/ops/settings.service';

export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, updateOnlinePaymentsSchema);
    const result = await updateOnlinePayments(auth, dto.enabled, getClientIp(request));
    return successResponse(result, {
      message: dto.enabled
        ? 'Online payments enabled'
        : 'Online payments disabled',
    });
  } catch (error) {
    return errorResponse(error);
  }
}
