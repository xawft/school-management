import { z } from 'zod';

export const createCalendarEventSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(5000).nullish(),
  eventType: z.enum([
    'PUBLIC_HOLIDAY',
    'MID_TERM_BREAK',
    'SCHOOL_EVENT',
    'EXAMINATION',
    'RESUMPTION',
    'SCHOOL_CLOSURE',
    'OTHER',
  ]),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'startDate must be YYYY-MM-DD'),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'endDate must be YYYY-MM-DD'),
  isAllDay: z.boolean().optional(),
});

export const updateCalendarEventSchema = createCalendarEventSchema.partial();

export type CreateCalendarEventDto = z.infer<typeof createCalendarEventSchema>;
export type UpdateCalendarEventDto = z.infer<typeof updateCalendarEventSchema>;
