import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { sendCommunication } from '@/services/communications/communications.service';

export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const result = await sendCommunication(auth, context.params.id, getClientIp(request));
    return successResponse(result, { message: `Communication sent to ${result.count} recipients` });
  } catch (error) {
    return errorResponse(error);
  }
}
