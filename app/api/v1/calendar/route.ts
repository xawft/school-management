import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { createdResponse, errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { createCalendarEventSchema } from '@/dtos/calendar/calendar.dto';
import { createCalendarEvent, listCalendarEvents } from '@/services/ops/calendar.service';

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const events = await listCalendarEvents(auth, {
      eventType: request.nextUrl.searchParams.get('eventType') ?? undefined,
      from: request.nextUrl.searchParams.get('from') ?? undefined,
      to: request.nextUrl.searchParams.get('to') ?? undefined,
    });
    return successResponse(events);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, createCalendarEventSchema);
    const event = await createCalendarEvent(
      auth,
      {
        title: dto.title,
        description: dto.description ?? undefined,
        eventType: dto.eventType,
        startDate: dto.startDate,
        endDate: dto.endDate,
        isAllDay: dto.isAllDay ?? true,
      },
      getClientIp(request),
    );
    return createdResponse(event, 'Calendar event created');
  } catch (error) {
    return errorResponse(error);
  }
}
