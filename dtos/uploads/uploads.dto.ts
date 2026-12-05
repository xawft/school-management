import { z } from 'zod';

export const presignUploadSchema = z.object({
  fileName: z.string().min(1).max(255),
  contentType: z.string().min(3).max(120),
  sizeBytes: z.number().int().min(1).max(10 * 1024 * 1024),
});

export type PresignUploadDto = z.infer<typeof presignUploadSchema>;
