import { z } from 'zod';

export const createLessonNoteSchema = z.object({
  classSubjectTeacherId: z.string().uuid(),
  termId: z.string().uuid(),
  weekNumber: z.number().int().min(1).max(20),
  topic: z.string().min(1).max(300),
  objectives: z.array(z.string().min(1).max(500)).min(1).max(20),
  content: z.string().max(20000).nullish(),
  behaviouralOutcome: z.string().max(2000).nullish(),
});

export const updateLessonNoteSchema = createLessonNoteSchema.omit({
  classSubjectTeacherId: true,
  termId: true,
}).partial();

export const listLessonNotesQuerySchema = z.object({
  classId: z.string().uuid().optional(),
  subjectId: z.string().uuid().optional(),
  termId: z.string().uuid().optional(),
});

export type CreateLessonNoteDto = z.infer<typeof createLessonNoteSchema>;
export type UpdateLessonNoteDto = z.infer<typeof updateLessonNoteSchema>;
export type ListLessonNotesQueryDto = z.infer<typeof listLessonNotesQuerySchema>;
