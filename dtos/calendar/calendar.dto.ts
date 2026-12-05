import { z } from 'zod';

export const createCalendarEventSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(5000).nullish(),
  eventType: z.enum(['HOLIDAY', 'EXAM', 'PTA_MEETING', 'RESUMPTION', 'CLOSING', 'OTHER']),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
});

export const updateCalendarEventSchema = createCalendarEventSchema.partial();

export type CreateCalendarEventDto = z.infer<typeof createCalendarEventSchema>;
export type UpdateCalendarEventDto = z.infer<typeof updateCalendarEventSchema>;
