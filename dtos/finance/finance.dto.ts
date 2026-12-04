import { z } from 'zod';

import { dateString, koboAmount, uuidSchema } from '@/common/validation/parse';

/* ------------------------------ Fee items ------------------------------ */

export const createFeeItemSchema = z.object({
  name: z.string().trim().min(1).max(80),
});
export const updateFeeItemSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  isActive: z.boolean().optional(),
});

/* --------------------------- Fee structures ---------------------------- */

export const createFeeStructureSchema = z.object({
  termId: uuidSchema('termId'),
  levelId: uuidSchema('levelId'),
  title: z.string().trim().max(120).nullish(),
  notes: z.string().trim().max(2000).nullish(),
});

export const updateFeeStructureSchema = z
  .object({
    title: z.string().trim().max(120).nullish(),
    notes: z.string().trim().max(2000).nullish(),
  })
  .refine((v) => v.title !== undefined || v.notes !== undefined, {
    message: 'Provide a title or notes to update',
  });

export const addFeeStructureItemSchema = z.object({
  feeItemId: uuidSchema('feeItemId'),
  description: z.string().trim().min(1).max(160),
  amountKobo: koboAmount,
  isRequired: z.boolean().default(true),
  dueDate: dateString.nullish(),
  position: z.number().int().min(0).default(0),
});

const amountPositive = koboAmount;

export const updateFeeStructureItemSchema = z
  .object({
    description: z.string().trim().min(1).max(160).optional(),
    amountKobo: amountPositive.optional(),
    dueDate: dateString.nullish(),
    position: z.number().int().min(0).optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    message: 'Provide at least one field to update',
  });

/* ------------------------- Student fee selections ---------------------- */

export const createFeeSelectionSchema = z.object({
  enrollmentId: uuidSchema('enrollmentId'),
  feeStructureItemId: uuidSchema('feeStructureItemId'),
});

export const updateFeeSelectionSchema = z.object({
  status: z.enum(['SELECTED', 'CANCELLED']),
  note: z.string().trim().max(500).nullish(),
});

/* ------------------------- Invoice generation -------------------------- */

export const generateInvoicesSchema = z.object({
  feeStructureId: uuidSchema('feeStructureId'),
});

export const generateClassInvoicesSchema = generateInvoicesSchema.extend({
  classId: uuidSchema('classId'),
});

export const retryInvoiceBatchSchema = z.object({});

/* ------------------------------- Payments ------------------------------ */

export const recordPaymentSchema = z.object({
  payerParentId: uuidSchema('payerParentId').nullish(),
  studentId: uuidSchema('studentId').nullish(),
  method: z.enum(['CASH', 'BANK_TRANSFER']),
  amountKobo: koboAmount,
  bankReference: z.string().trim().max(200).nullish(),
  note: z.string().trim().max(500).nullish(),
  intendedAllocations: z
    .array(
      z.object({
        invoiceId: uuidSchema('invoiceId'),
        amountKobo: z.number().int().positive(),
      }),
    )
    .min(1)
    .max(50),
});

export const allocatePaymentSchema = z.object({
  allocations: z
    .array(
      z.object({
        invoiceId: uuidSchema('invoiceId'),
        amountKobo: z.number().int().positive(),
  }),
    )
    .min(1)
    .max(50),
});

export const reversePaymentSchema = z.object({
  amountKobo: koboAmount,
  reason: z.string().trim().min(3).max(1000),
});

export const listPaymentsQuerySchema = z.object({
  studentId: uuidSchema('studentId').optional(),
  payerParentId: uuidSchema('payerParentId').optional(),
  method: z.enum(['CASH', 'BANK_TRANSFER', 'PAYSTACK']).optional(),
  status: z.enum(['PENDING', 'SUCCESS', 'FAILED', 'PARTIALLY_REVERSED', 'REVERSED']).optional(),
});

export const initiatePaystackSchema = z.object({
  studentId: uuidSchema('studentId'),
  amountKobo: koboAmount,
  intendedAllocations: z
    .array(
      z.object({
        invoiceId: uuidSchema('pendingInvoiceId'),
        amountKobo: z.number().int().positive(),
  }),
    )
    .min(1)
    .max(20),
  callbackUrl: z.string().url().optional(),
});

/* ------------------------------- Expenses ------------------------------ */

export const createExpenseSchema = z.object({
  categoryId: uuidSchema('categoryId'),
  description: z.string().trim().min(3).max(2000),
  vendor: z.string().trim().max(200).nullish(),
  amountKobo: koboAmount,
  expenseDate: dateString,
  method: z.enum(['CASH', 'BANK_TRANSFER', 'CHEQUE', 'CARD', 'OTHER']).nullish(),
  reference: z.string().trim().max(80).nullish(),
});

export const updateExpenseSchema = z
  .object({
    description: z.string().trim().min(3).max(2000).optional(),
    vendor: z.string().trim().max(200).nullish(),
    amountKobo: koboAmount.optional(),
    expenseDate: dateString.optional(),
    method: z.enum(['CASH', 'BANK_TRANSFER', 'CHEQUE', 'CARD', 'OTHER']).nullish(),
    reference: z.string().trim().max(80).nullish(),
    categoryId: uuidSchema('categoryId').optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    message: 'Provide at least one field to update',
  });

export const expenseActionSchema = z.object({
  note: z.string().trim().max(500).nullish(),
});

export const createExpenseCategorySchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(500).nullish(),
});

export const updateExpenseCategorySchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(500).nullish(),
  isActive: z.boolean().optional(),
});

export type CreateFeeItemDto = z.infer<typeof createFeeItemSchema>;
export type UpdateFeeItemDto = z.infer<typeof updateFeeItemSchema>;
export type CreateFeeStructureDto = z.infer<typeof createFeeStructureSchema>;
export type UpdateFeeStructureDto = z.infer<typeof updateFeeStructureSchema>;
export type AddFeeStructureItemDto = z.infer<typeof addFeeStructureItemSchema>;
export type UpdateFeeStructureItemDto = z.infer<typeof updateFeeStructureItemSchema>;
export type CreateFeeSelectionDto = z.infer<typeof createFeeSelectionSchema>;
export type UpdateFeeSelectionDto = z.infer<typeof updateFeeSelectionSchema>;
export type GenerateInvoicesDto = z.infer<typeof generateInvoicesSchema>;
export type GenerateClassInvoicesDto = z.infer<typeof generateClassInvoicesSchema>;
export type RecordPaymentDto = z.infer<typeof recordPaymentSchema>;
export type AllocatePaymentDto = z.infer<typeof allocatePaymentSchema>;
export type ReversePaymentDto = z.infer<typeof reversePaymentSchema>;
export type ListPaymentsQueryDto = z.infer<typeof listPaymentsQuerySchema>;
export type InitiatePaystackDto = z.infer<typeof initiatePaystackSchema>;
export type CreateExpenseDto = z.infer<typeof createExpenseSchema>;
export type UpdateExpenseDto = z.infer<typeof updateExpenseSchema>;
export type CreateExpenseCategoryDto = z.infer<typeof createExpenseCategorySchema>;
export type UpdateExpenseCategoryDto = z.infer<typeof updateExpenseCategorySchema>;
