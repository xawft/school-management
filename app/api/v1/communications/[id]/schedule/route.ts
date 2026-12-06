import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { scheduleCommunicationSchema } from '@/dtos/communications/communications.dto';
import { scheduleCommunication } from '@/services/communications/communications.service';

export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, scheduleCommunicationSchema);
    const communication = await scheduleCommunication(
      auth,
      context.params.id,
      dto.scheduledFor.toISOString(),
      getClientIp(request),
    );
    return successResponse(communication, { message: 'Communication scheduled' });
  } catch (error) {
    return errorResponse(error);
  }
}
