import { z } from 'zod';

export const createPromotionBatchSchema = z.object({
  fromSessionId: z.string().uuid(),
  toSessionId: z.string().uuid(),
  classLevelId: z.string().uuid(),
  promotionThreshold: z
    .string()
    .regex(/^\d{1,3}(\.\d{1,2})?$/, 'Threshold must be a percentage like 45 or 45.50')
    .optional(),
});

export const overridePromotionDecisionSchema = z.object({
  decision: z.enum(['PROMOTED', 'REPEATED', 'GRADUATED', 'WITHDRAWN', 'TRANSFERRED']),
  reason: z.string().min(5).max(1000),
});

export type CreatePromotionBatchDto = z.infer<typeof createPromotionBatchSchema>;
export type OverridePromotionDecisionDto = z.infer<typeof overridePromotionDecisionSchema>;
