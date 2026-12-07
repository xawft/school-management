import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { updateCalendarEventSchema } from '@/dtos/calendar/calendar.dto';
import { deleteCalendarEvent, getCalendarEvent, updateCalendarEvent } from '@/services/ops/calendar.service';

export async function GET(
  _request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const event = await getCalendarEvent(auth, context.params.id);
    return successResponse(event);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, updateCalendarEventSchema);
    const event = await updateCalendarEvent(
      auth,
      context.params.id,
      {
        ...dto,
        description: dto.description ?? undefined,
        isAllDay: dto.isAllDay ?? undefined,
      },
      getClientIp(request),
    );
    return successResponse(event, { message: 'Calendar event updated' });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    await deleteCalendarEvent(auth, context.params.id, getClientIp(request));
    return successResponse({ ok: true }, { message: 'Calendar event deleted' });
  } catch (error) {
    return errorResponse(error);
  }
}
