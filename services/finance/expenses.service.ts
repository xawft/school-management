import 'server-only';

import { and, desc, eq, sql } from 'drizzle-orm';

import { writeAudit } from '@/common/audit/audit';
import { BadRequestError, ForbiddenError, NotFoundError } from '@/common/errors/api-error';
import type { AuthenticatedUser } from '@/common/auth/session';
import { assertPermission, PERMISSIONS } from '@/common/guards/permissions';
import { db } from '@/db';
import { expenseCategories, expenses, users } from '@/db/schema';

const readPerm = [PERMISSIONS.EXPENSES_MANAGE, PERMISSIONS.EXPENSES_APPROVE];

export async function listExpenses(
  auth: AuthenticatedUser,
  query: { status?: string; categoryId?: string; page?: number; limit?: number; offset?: number },
): Promise<{ items: unknown[]; total: number }> {
  assertPermission(auth, readPerm);

  const conditions = [];
  if (query.status) conditions.push(sql`${expenses.status} = ${query.status}`);
  if (query.categoryId) conditions.push(eq(expenses.categoryId, query.categoryId));

  const where = conditions.length ? and(...conditions) : undefined;
  const limit = query.limit ?? 20;
  const offset = query.offset ?? 0;

  const items = await db
    .select({
      id: expenses.id,
      description: expenses.description,
      vendor: expenses.vendor,
      amountKobo: expenses.amountKobo,
      expenseDate: expenses.expenseDate,
      method: expenses.method,
      reference: expenses.reference,
      status: expenses.status,
      submittedAt: expenses.submittedAt,
      approvedAt: expenses.approvedAt,
      paidAt: expenses.paidAt,
      rejectionReason: expenses.rejectionReason,
      categoryName: expenseCategories.name,
      recordedByName: sql<string | null>`(select (u.email) from users u where u.id = ${expenses.recordedBy})`,
    })
    .from(expenses)
    .innerJoin(expenseCategories, eq(expenses.categoryId, expenseCategories.id))
    .where(where)
    .orderBy(desc(expenses.expenseDate))
    .limit(limit)
    .offset(offset);

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(expenses)
    .where(where);

  return { items, total: count };
}

export async function createExpense(
  auth: AuthenticatedUser,
  input: {
    categoryId: string;
    description: string;
    vendor?: string | null;
    amountKobo: number;
    expenseDate: string;
    method?: string | null;
    reference?: string | null;
  },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.EXPENSES_MANAGE);

  const [category] = await db
    .select({ id: expenseCategories.id })
    .from(expenseCategories)
    .where(eq(expenseCategories.id, input.categoryId))
    .limit(1);
  if (!category) throw new NotFoundError('Expense category');

  const [created] = await db
    .insert(expenses)
    .values({
      categoryId: input.categoryId,
      description: input.description,
      vendor: input.vendor ?? null,
      amountKobo: input.amountKobo,
      expenseDate: input.expenseDate,
      method: (input.method as typeof expenses.$inferInsert.method) ?? null,
      reference: input.reference ?? null,
      status: 'DRAFT',
      recordedBy: auth.userId,
    })
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'EXPENSE_CREATED',
    entityType: 'expenses',
    entityId: created!.id,
    newValue: { amountKobo: input.amountKobo, categoryId: input.categoryId },
    ip,
  });

  return created!;
}

export async function updateExpense(
  auth: AuthenticatedUser,
  id: string,
  input: {
    description?: string;
    vendor?: string | null;
    amountKobo?: number;
    expenseDate?: string;
    method?: string | null;
    reference?: string | null;
    categoryId?: string;
  },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.EXPENSES_MANAGE);

  const [existing] = await db.select().from(expenses).where(eq(expenses.id, id)).limit(1);
  if (!existing) throw new NotFoundError('Expense');

  // Approved and paid amounts can only be corrected through an audited new
  // record or reversal, not a silent edit.
  if (['APPROVED', 'PAID'].includes(existing.status) && input.amountKobo !== undefined && input.amountKobo !== existing.amountKobo) {
    throw new BadRequestError(
      'The amount of an approved or paid expense can no longer be edited. Record an adjustment instead.',
    );
  }
  if (['REJECTED', 'CANCELLED', 'PAID'].includes(existing.status)) {
    throw new BadRequestError(`An expense in ${existing.status} state can no longer be edited.`);
  }

  const [updated] = await db
    .update(expenses)
    .set({
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.vendor !== undefined ? { vendor: input.vendor } : {}),
      ...(input.amountKobo !== undefined ? { amountKobo: input.amountKobo } : {}),
      ...(input.expenseDate !== undefined ? { expenseDate: input.expenseDate } : {}),
      ...(input.method !== undefined ? { method: (input.method as typeof expenses.$inferInsert.method) } : {}),
      ...(input.reference !== undefined ? { reference: input.reference } : {}),
      ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
      updatedAt: new Date(),
    })
    .where(eq(expenses.id, id))
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'EXPENSE_UPDATED',
    entityType: 'expenses',
    entityId: id,
    oldValue: { amountKobo: existing.amountKobo, status: existing.status },
    newValue: input,
    ip,
  });

  return updated!;
}

export async function submitExpense(auth: AuthenticatedUser, id: string, ip: string | null) {
  assertPermission(auth, PERMISSIONS.EXPENSES_MANAGE);

  const [updated] = await db
    .update(expenses)
    .set({ status: 'SUBMITTED', submittedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(expenses.id, id), eq(expenses.status, 'DRAFT')))
    .returning();

  if (!updated) throw new BadRequestError('Only DRAFT expenses can be submitted.');

  await writeAudit({ actorId: auth.userId, action: 'EXPENSE_SUBMITTED', entityType: 'expenses', entityId: id, ip });
  return updated;
}

/** Principal-level approval; a user can never approve their own expense. */
export async function approveExpense(auth: AuthenticatedUser, id: string, ip: string | null) {
  assertPermission(auth, PERMISSIONS.EXPENSES_APPROVE);

  const [existing] = await db.select().from(expenses).where(eq(expenses.id, id)).limit(1);
  if (!existing) throw new NotFoundError('Expense');
  if (existing.status !== 'SUBMITTED') {
    throw new BadRequestError('Only SUBMITTED expenses can be approved.');
  }
  if (existing.recordedBy === auth.userId) {
    throw new ForbiddenError('You cannot approve an expense you recorded yourself.');
  }

  const [updated] = await db
    .update(expenses)
    .set({ status: 'APPROVED', approvedBy: auth.userId, approvedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(expenses.id, id), eq(expenses.status, 'SUBMITTED')))
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'EXPENSE_APPROVED',
    entityType: 'expenses',
    entityId: id,
    newValue: { approvedBy: auth.userId },
    ip,
  });

  return updated!;
}

export async function rejectExpense(
  auth: AuthenticatedUser,
  id: string,
  input: { note?: string | null },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.EXPENSES_APPROVE);

  const [existing] = await db.select().from(expenses).where(eq(expenses.id, id)).limit(1);
  if (!existing) throw new NotFoundError('Expense');
  if (existing.status !== 'SUBMITTED') {
    throw new BadRequestError('Only SUBMITTED expenses can be rejected.');
  }
  if (existing.recordedBy === auth.userId) {
    throw new ForbiddenError('You cannot reject an expense you recorded yourself.');
  }

  const [updated] = await db
    .update(expenses)
    .set({
      status: 'REJECTED',
      rejectionReason: input.note ?? null,
      approvedBy: auth.userId,
      approvedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(expenses.id, id), eq(expenses.status, 'SUBMITTED')))
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'EXPENSE_REJECTED',
    entityType: 'expenses',
    entityId: id,
    newValue: { note: input.note ?? null },
    ip,
  });

  return updated!;
}

export async function markExpensePaid(auth: AuthenticatedUser, id: string, ip: string | null) {
  assertPermission(auth, PERMISSIONS.EXPENSES_MANAGE);

  const [updated] = await db
    .update(expenses)
    .set({ status: 'PAID', paidBy: auth.userId, paidAt: new Date(), updatedAt: new Date() })
    .where(and(eq(expenses.id, id), eq(expenses.status, 'APPROVED')))
    .returning();

  if (!updated) throw new BadRequestError('Only APPROVED expenses can be marked as paid.');

  await writeAudit({
    actorId: auth.userId,
    action: 'EXPENSE_PAID',
    entityType: 'expenses',
    entityId: id,
    newValue: { paidBy: auth.userId },
    ip,
  });

  return updated;
}

export async function getExpense(auth: AuthenticatedUser, id: string) {
  assertPermission(auth, readPerm);

  const [expense] = await db
    .select({
      id: expenses.id,
      description: expenses.description,
      vendor: expenses.vendor,
      amountKobo: expenses.amountKobo,
      expenseDate: expenses.expenseDate,
      method: expenses.method,
      reference: expenses.reference,
      receiptKey: expenses.receiptKey,
      status: expenses.status,
      submittedAt: expenses.submittedAt,
      approvedAt: expenses.approvedAt,
      paidAt: expenses.paidAt,
      rejectionReason: expenses.rejectionReason,
      recordedBy: expenses.recordedBy,
      approvedBy: expenses.approvedBy,
      paidBy: expenses.paidBy,
      categoryId: expenses.categoryId,
      categoryName: expenseCategories.name,
      recordedByEmail: sql<string | null>`(select u.email from users u where u.id = ${expenses.recordedBy})`,
    })
    .from(expenses)
    .innerJoin(expenseCategories, eq(expenses.categoryId, expenseCategories.id))
    .where(eq(expenses.id, id))
    .limit(1);

  if (!expense) throw new NotFoundError('Expense');
  return expense;
}

/* --------------------------- Categories -------------------------------- */

export async function listExpenseCategories(auth: AuthenticatedUser) {
  assertPermission(auth, readPerm);
  return db.select().from(expenseCategories).orderBy(expenseCategories.name);
}

export async function createExpenseCategory(
  auth: AuthenticatedUser,
  input: { name: string; description?: string | null },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.EXPENSES_MANAGE);

  const [created] = await db
    .insert(expenseCategories)
    .values({ name: input.name, description: input.description ?? null })
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'EXPENSE_CATEGORY_CREATED',
    entityType: 'expense_categories',
    entityId: created!.id,
    newValue: input,
    ip,
  });

  return created!;
}

export async function updateExpenseCategory(
  auth: AuthenticatedUser,
  id: string,
  input: { name?: string; description?: string | null; isActive?: boolean },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.EXPENSES_MANAGE);

  const [updated] = await db
    .update(expenseCategories)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    })
    .where(eq(expenseCategories.id, id))
    .returning();

  if (!updated) throw new NotFoundError('Expense category');

  await writeAudit({
    actorId: auth.userId,
    action: 'EXPENSE_CATEGORY_UPDATED',
    entityType: 'expense_categories',
    entityId: id,
    newValue: input,
    ip,
  });

  return updated;
}
