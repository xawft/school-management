import { z } from 'zod';

export const notificationsQuerySchema = z.object({
  unreadOnly: z.boolean().optional(),
  limit: z.number().int().min(1).max(100).optional(),
});

export type NotificationsQueryDto = z.infer<typeof notificationsQuerySchema>;
