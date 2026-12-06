import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { listCommunicationRecipients } from '@/services/communications/communications.service';

export async function GET(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const recipients = await listCommunicationRecipients(auth, context.params.id);
    return successResponse(recipients.items);
  } catch (error) {
    return errorResponse(error);
  }
}
