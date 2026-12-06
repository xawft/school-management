import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { createdResponse, errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { createCommunicationSchema } from '@/dtos/communications/communications.dto';
import { createCommunication, listCommunications } from '@/services/communications/communications.service';

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const communications = await listCommunications(auth);
    return successResponse(communications);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, createCommunicationSchema);
    const communication = await createCommunication(auth, {
      ...dto,
      scheduledFor: dto.scheduledFor ? dto.scheduledFor.toISOString() : null,
    }, getClientIp(request));
    return createdResponse(communication, 'Communication created');
  } catch (error) {
    return errorResponse(error);
  }
}
