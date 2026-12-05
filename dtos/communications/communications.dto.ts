import { z } from 'zod';

export const createCommunicationSchema = z.object({
  title: z.string().min(1).max(200),
  message: z.string().min(1).max(10000),
  type: z.enum(['ANNOUNCEMENT', 'URGENT', 'EVENT', 'BILLING', 'ACADEMIC']),
  targetType: z.enum(['ALL_PARENTS', 'ALL_STAFF', 'CLASS', 'STUDENT', 'PARENT', 'STAFF']),
  studentId: z.string().uuid().nullish(),
  classId: z.string().uuid().nullish(),
  parentUserId: z.string().uuid().nullish(),
  staffUserId: z.string().uuid().nullish(),
  scheduledFor: z.coerce.date().nullish(),
});

export const scheduleCommunicationSchema = z.object({
  scheduledFor: z.coerce.date(),
});

export type CreateCommunicationDto = z.infer<typeof createCommunicationSchema>;
