import 'server-only';

import { eq } from 'drizzle-orm';

import { assertPermission, PERMISSIONS } from '@/common/guards/permissions';
import { NotFoundError } from '@/common/errors/api-error';
import type { AuthenticatedUser } from '@/common/auth/session';
import { writeAudit } from '@/common/audit/audit';
import { db } from '@/db';
import { schoolSettings } from '@/db/schema';

type SettingsRow = typeof schoolSettings.$inferSelect;

export async function getSettingsRow(): Promise<SettingsRow> {
  const [row] = await db
    .select()
    .from(schoolSettings)
    .where(eq(schoolSettings.singletonKey, 1))
    .limit(1);
  if (!row) throw new NotFoundError('School settings');
  return row;
}

/** Public-facing subset any authenticated portal user may read. */
export async function getSchoolSettings(_auth: AuthenticatedUser) {
  const row = await getSettingsRow();
  return {
    name: row.name,
    motto: row.motto,
    address: row.address,
    phone: row.phone,
    email: row.email,
    reportFooter: row.reportFooter,
    privacyNotice: row.privacyNotice,
  };
}

/** Bank account + WhatsApp details shown to parents for bank transfers. */
export async function getPaymentDetails(_auth: AuthenticatedUser) {
  const row = await getSettingsRow();
  return {
    bankName: row.feeBankName,
    accountName: row.feeAccountName,
    accountNumber: row.feeAccountNumber,
    instructions: row.feeBankInstructions,
    whatsappNumber: row.paymentWhatsAppNumber,
    allowOnlinePayments: row.allowOnlinePayments,
  };
}

export async function updateSchoolSettings(
  auth: AuthenticatedUser,
  input: Partial<{
    name: string;
    motto: string | null;
    address: string | null;
    phone: string | null;
    email: string | null;
    principalName: string | null;
    reportFooter: string | null;
    privacyNotice: string | null;
    holdResultsForFees: boolean;
    studentsSeeFees: boolean;
    allowInstalments: boolean;
    defaultPromotionThreshold: string;
  }>,
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.SCHOOL_SETTINGS_MANAGE);
  const existing = await getSettingsRow();

  const [updated] = await db
    .update(schoolSettings)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(schoolSettings.singletonKey, 1))
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'SCHOOL_SETTINGS_UPDATED',
    entityType: 'school_settings',
    entityId: existing.id,
    oldValue: null,
    newValue: input as Record<string, unknown>,
    ip,
  });

  return updated!;
}

export async function updatePaymentDetails(
  auth: AuthenticatedUser,
  input: {
    feeBankName?: string | null;
    feeAccountName?: string | null;
    feeAccountNumber?: string | null;
    feeBankInstructions?: string | null;
    paymentWhatsAppNumber?: string | null;
  },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.PAYMENTS_SETTINGS_MANAGE);
  const existing = await getSettingsRow();

  const [updated] = await db
    .update(schoolSettings)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(schoolSettings.singletonKey, 1))
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'PAYMENT_DETAILS_UPDATED',
    entityType: 'school_settings',
    entityId: existing.id,
    newValue: input as Record<string, unknown>,
    ip,
  });

  return updated!;
}

export async function updateOnlinePayments(
  auth: AuthenticatedUser,
  enabled: boolean,
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.PAYMENTS_SETTINGS_MANAGE);

  const [updated] = await db
    .update(schoolSettings)
    .set({ allowOnlinePayments: enabled, updatedAt: new Date() })
    .where(eq(schoolSettings.singletonKey, 1))
    .returning();
  if (!updated) throw new NotFoundError('School settings');

  await writeAudit({
    actorId: auth.userId,
    action: enabled ? 'ONLINE_PAYMENTS_ENABLED' : 'ONLINE_PAYMENTS_DISABLED',
    entityType: 'school_settings',
    entityId: updated.id,
    newValue: { allowOnlinePayments: enabled },
    ip,
  });

  return { allowOnlinePayments: updated.allowOnlinePayments };
}
