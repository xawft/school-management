import { z } from 'zod';

export const createAttendanceSessionSchema = z.object({
  classId: z.string().uuid(),
  termId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
});

export const saveAttendanceEntriesSchema = z.object({
  entries: z
    .array(
      z.object({
        enrollmentId: z.string().uuid(),
        status: z.enum(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED']),
        reason: z.string().max(300).nullish(),
        remarks: z.string().max(300).nullish(),
      }),
    )
    .min(1)
    .max(100),
});

export const listAttendanceQuerySchema = z.object({
  classId: z.string().uuid().optional(),
  termId: z.string().uuid().optional(),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export type CreateAttendanceSessionDto = z.infer<typeof createAttendanceSessionSchema>;
export type SaveAttendanceEntriesDto = z.infer<typeof saveAttendanceEntriesSchema>;
export type ListAttendanceQueryDto = z.infer<typeof listAttendanceQuerySchema>;
