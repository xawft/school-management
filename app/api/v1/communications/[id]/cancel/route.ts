import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { cancelCommunication } from '@/services/communications/communications.service';

export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const communication = await cancelCommunication(auth, context.params.id, getClientIp(request));
    return successResponse(communication, { message: 'Scheduled communication cancelled' });
  } catch (error) {
    return errorResponse(error);
  }
}
