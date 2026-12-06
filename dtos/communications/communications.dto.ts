import { z } from 'zod';

export const createCommunicationSchema = z.object({
  title: z.string().min(1).max(200),
  message: z.string().min(1).max(10000),
  type: z.enum(['ALERT', 'ANNOUNCEMENT', 'REMINDER']),
  targetType: z.enum(['INDIVIDUAL', 'CLASS', 'ALL_GUARDIANS']),
  studentId: z.string().uuid().nullish(),
  classId: z.string().uuid().nullish(),
  scheduledFor: z.coerce.date().nullish(),
});

export const updateCommunicationSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  message: z.string().min(1).max(10000).optional(),
  type: z.enum(['ALERT', 'ANNOUNCEMENT', 'REMINDER']).optional(),
});

export const scheduleCommunicationSchema = z.object({
  scheduledFor: z.coerce.date(),
});

export type CreateCommunicationDto = z.infer<typeof createCommunicationSchema>;
export type UpdateCommunicationDto = z.infer<typeof updateCommunicationSchema>;
export type ScheduleCommunicationDto = z.infer<typeof scheduleCommunicationSchema>;
