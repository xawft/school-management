import { z } from 'zod';

export const createResultSheetSchema = z.object({
  termId: z.string().uuid(),
  classId: z.string().uuid(),
  subjectId: z.string().uuid(),
  schemeId: z.string().uuid(),
});

export const saveSheetEntriesSchema = z.object({
  entries: z
    .array(
      z.object({
        enrollmentId: z.string().uuid(),
        componentId: z.string().uuid(),
        score: z.number().min(0).max(100).nullable(),
        isAbsent: z.boolean(),
      }),
    )
    .min(1)
    .max(200),
});

export const updateSheetEntrySchema = z.object({
  score: z.number().min(0).max(100).nullable(),
  isAbsent: z.boolean(),
});

export const returnSheetSchema = z.object({
  note: z.string().max(500).nullish(),
});

export const listResultsQuerySchema = z.object({
  termId: z.string().uuid().optional(),
  classId: z.string().uuid().optional(),
  status: z.string().max(20).optional(),
});

export const submitClassResultsSchema = z.object({
  termId: z.string().uuid(),
});

export const returnClassResultsSchema = z.object({
  note: z.string().max(500).nullish(),
});

export const unlockRequestSchema = z.object({
  sheetId: z.string().uuid(),
  reason: z.string().min(5).max(1000),
});

export const resolveUnlockRequestSchema = z.object({
  note: z.string().max(500).nullish(),
});

export const saveReportCommentsSchema = z.object({
  termId: z.string().uuid(),
  enrollmentId: z.string().uuid(),
  formTeacherComment: z.string().max(1000).nullish(),
  principalComment: z.string().max(1000).nullish(),
});

export type CreateResultSheetDto = z.infer<typeof createResultSheetSchema>;
export type SaveSheetEntriesDto = z.infer<typeof saveSheetEntriesSchema>;
export type UpdateSheetEntryDto = z.infer<typeof updateSheetEntrySchema>;
export type SubmitClassResultsDto = z.infer<typeof submitClassResultsSchema>;
export type UnlockRequestDto = z.infer<typeof unlockRequestSchema>;
export type SaveReportCommentsDto = z.infer<typeof saveReportCommentsSchema>;
