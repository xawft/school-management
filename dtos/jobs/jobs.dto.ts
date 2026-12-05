import { z } from 'zod';

export const tickSchema = z.object({
  limit: z.number().int().min(1).max(100).optional(),
});

export type TickDto = z.infer<typeof tickSchema>;
