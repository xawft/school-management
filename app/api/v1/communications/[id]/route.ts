import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { updateCommunicationSchema } from '@/dtos/communications/communications.dto';
import { updateCommunication } from '@/services/communications/communications.service';

export async function PATCH(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, updateCommunicationSchema);
    const communication = await updateCommunication(auth, context.params.id, dto, getClientIp(request));
    return successResponse(communication, { message: 'Communication updated' });
  } catch (error) {
    return errorResponse(error);
  }
}
