import 'server-only';

import { and, asc, desc, eq, gte, sql } from 'drizzle-orm';

import { assertPermission, PERMISSIONS } from '@/common/guards/permissions';
import { BadRequestError, NotFoundError } from '@/common/errors/api-error';
import type { AuthenticatedUser } from '@/common/auth/session';
import { writeAudit } from '@/common/audit/audit';
import { db } from '@/db';
import { schoolCalendarEvents } from '@/db/schema';

const CALENDAR_EVENT_TYPES = [
  'PUBLIC_HOLIDAY',
  'MID_TERM_BREAK',
  'SCHOOL_EVENT',
  'EXAMINATION',
  'RESUMPTION',
  'SCHOOL_CLOSURE',
  'OTHER',
] as const;

export type CalendarEventType = (typeof CALENDAR_EVENT_TYPES)[number];

export async function listCalendarEvents(
  auth: AuthenticatedUser,
  query: { eventType?: string; from?: string; to?: string },
) {
  void auth;

  const conditions = [];
  if (query.eventType) {
    if (!CALENDAR_EVENT_TYPES.includes(query.eventType as CalendarEventType)) {
      throw new BadRequestError('Unknown event type.');
    }
    conditions.push(eq(schoolCalendarEvents.eventType, query.eventType as CalendarEventType));
  }
  if (query.from) conditions.push(gte(schoolCalendarEvents.endDate, query.from));
  if (query.to) conditions.push(sql`${schoolCalendarEvents.startDate} <= ${query.to}`);

  const where = conditions.length > 0 ? and(...conditions) : undefined;

  return db
    .select()
    .from(schoolCalendarEvents)
    .where(where)
    .orderBy(asc(schoolCalendarEvents.startDate))
    .limit(365);
}

export async function listUpcomingEvents(auth: AuthenticatedUser, limit = 20) {
  void auth;
  const today = new Date().toISOString().slice(0, 10);

  return db
    .select()
    .from(schoolCalendarEvents)
    .where(gte(schoolCalendarEvents.endDate, today))
    .orderBy(asc(schoolCalendarEvents.startDate))
    .limit(limit);
}

export async function getCalendarEvent(auth: AuthenticatedUser, id: string) {
  void auth;
  const [row] = await db
    .select()
    .from(schoolCalendarEvents)
    .where(eq(schoolCalendarEvents.id, id))
    .limit(1);
  if (!row) throw new NotFoundError('Calendar event');
  return row;
}

export async function createCalendarEvent(
  auth: AuthenticatedUser,
  input: {
    title: string;
    description?: string | null;
    eventType: CalendarEventType;
    startDate: string;
    endDate: string;
    isAllDay?: boolean;
  },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.CALENDAR_MANAGE);
  if (input.endDate < input.startDate) {
    throw new BadRequestError('The event end date cannot be before its start date.');
  }

  const [created] = await db
    .insert(schoolCalendarEvents)
    .values({
      title: input.title,
      description: input.description ?? null,
      eventType: input.eventType,
      startDate: input.startDate,
      endDate: input.endDate,
      isAllDay: input.isAllDay ?? true,
      createdBy: auth.userId,
    })
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'CALENDAR_EVENT_CREATED',
    entityType: 'school_calendar_events',
    entityId: created!.id,
    newValue: { title: input.title, startDate: input.startDate, endDate: input.endDate },
    ip,
  });

  return created!;
}

export async function updateCalendarEvent(
  auth: AuthenticatedUser,
  id: string,
  input: Partial<{
    title: string;
    description: string | null;
    eventType: CalendarEventType;
    startDate: string;
    endDate: string;
    isAllDay: boolean;
  }>,
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.CALENDAR_MANAGE);
  await getCalendarEvent(auth, id);

  const [updated] = await db
    .update(schoolCalendarEvents)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(schoolCalendarEvents.id, id))
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'CALENDAR_EVENT_UPDATED',
    entityType: 'school_calendar_events',
    entityId: id,
    newValue: input as Record<string, unknown>,
    ip,
  });

  return updated!;
}

export async function deleteCalendarEvent(auth: AuthenticatedUser, id: string, ip: string | null) {
  assertPermission(auth, PERMISSIONS.CALENDAR_MANAGE);
  const existing = await getCalendarEvent(auth, id);

  await db.delete(schoolCalendarEvents).where(eq(schoolCalendarEvents.id, id));

  await writeAudit({
    actorId: auth.userId,
    action: 'CALENDAR_EVENT_DELETED',
    entityType: 'school_calendar_events',
    entityId: id,
    oldValue: { title: existing.title, startDate: existing.startDate },
    ip,
  });
}
