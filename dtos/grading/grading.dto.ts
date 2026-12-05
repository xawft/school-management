import { z } from 'zod';

import { koboAmount, uuidSchema, dateString } from '@/common/validation/parse';

const section = z.enum([
  'KINDERGARTEN',
  'NURSERY',
  'PRIMARY',
  'JUNIOR_SECONDARY',
  'SENIOR_SECONDARY',
]);

export const createGradingSchemeSchema = z.object({
  name: z.string().min(1).max(100),
  section: section.nullish(),
  passMark: z.number().min(0).max(100),
  isDefault: z.boolean().optional(),
});

export const updateGradingSchemeSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  section: section.nullish(),
  passMark: z.number().min(0).max(100).optional(),
  isDefault: z.boolean().optional(),
});

export const addAssessmentComponentSchema = z.object({
  name: z.string().min(1).max(80),
  maxScore: z.number().min(1).max(100),
  position: z.number().int().min(1),
});

export const updateAssessmentComponentSchema = addAssessmentComponentSchema.partial();

export const addGradeBoundarySchema = z.object({
  grade: z.string().min(1).max(10),
  minScore: z.number().min(0).max(100),
  maxScore: z.number().min(0).max(100),
  remark: z.string().max(120).nullish(),
});

export const updateGradeBoundarySchema = addGradeBoundarySchema.partial();

export const createBehaviourTraitSchema = z.object({
  name: z.string().min(1).max(80),
  category: z.enum(['AFFECTIVE', 'PSYCHOMOTOR']),
  position: z.number().int().min(1),
});

export const updateBehaviourTraitSchema = createBehaviourTraitSchema.partial();

export type CreateGradingSchemeDto = z.infer<typeof createGradingSchemeSchema>;
export type UpdateGradingSchemeDto = z.infer<typeof updateGradingSchemeSchema>;
export type AddAssessmentComponentDto = z.infer<typeof addAssessmentComponentSchema>;
export type UpdateAssessmentComponentDto = z.infer<typeof updateAssessmentComponentSchema>;
export type AddGradeBoundaryDto = z.infer<typeof addGradeBoundarySchema>;
export type UpdateGradeBoundaryDto = z.infer<typeof updateGradeBoundarySchema>;
export type CreateBehaviourTraitDto = z.infer<typeof createBehaviourTraitSchema>;
export type UpdateBehaviourTraitDto = z.infer<typeof updateBehaviourTraitSchema>;
export { uuidSchema, dateString };
