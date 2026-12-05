import { z } from 'zod';

export const updateSchoolSettingsSchema = z.object({
  schoolName: z.string().min(1).max(200).optional(),
  motto: z.string().max(300).nullish(),
  address: z.string().max(500).nullish(),
  phone: z.string().max(30).nullish(),
  email: z.string().email().nullish(),
  reportFooter: z.string().max(500).nullish(),
  privacyNotice: z.string().max(5000).nullish(),
});

export const updatePaymentDetailsSchema = z.object({
  bankName: z.string().max(150).nullish(),
  accountName: z.string().max(150).nullish(),
  accountNumber: z.string().max(30).nullish(),
  instructions: z.string().max(2000).nullish(),
  whatsappNumber: z.string().max(30).nullish(),
});

export const updateOnlinePaymentsSchema = z.object({
  enabled: z.boolean(),
});

export type UpdateSchoolSettingsDto = z.infer<typeof updateSchoolSettingsSchema>;
export type UpdatePaymentDetailsDto = z.infer<typeof updatePaymentDetailsSchema>;
export type UpdateOnlinePaymentsDto = z.infer<typeof updateOnlinePaymentsSchema>;
