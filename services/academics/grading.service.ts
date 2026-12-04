import 'server-only';

import { asc, eq, sql } from 'drizzle-orm';

import { writeAudit } from '@/common/audit/audit';
import { BadRequestError, NotFoundError } from '@/common/errors/api-error';
import type { AuthenticatedUser } from '@/common/auth/session';
import { assertPermission, PERMISSIONS } from '@/common/guards/permissions';
import { db } from '@/db';
import {
  assessmentComponents,
  behaviourTraits,
  gradeBoundaries,
  gradingSchemes,
} from '@/db/schema';

const MANAGE = PERMISSIONS.ACADEMICS_MANAGE;
const READ = [PERMISSIONS.ACADEMICS_MANAGE, PERMISSIONS.STUDENTS_READ, PERMISSIONS.RESULTS_ENTRY];

export async function listGradingSchemes(auth: AuthenticatedUser) {
  assertPermission(auth, READ);
  return db.select().from(gradingSchemes).orderBy(asc(gradingSchemes.name));
}

export async function createGradingScheme(
  auth: AuthenticatedUser,
  input: { name: string; section?: 'KINDERGARTEN' | 'NURSERY' | 'PRIMARY' | 'JUNIOR_SECONDARY' | 'SENIOR_SECONDARY' | null; passMark: number; isDefault?: boolean },
  ip: string | null,
) {
  assertPermission(auth, MANAGE);

  if (input.isDefault) {
    await db.update(gradingSchemes).set({ isDefault: false });
  }

  const [created] = await db
    .insert(gradingSchemes)
    .values({
      name: input.name,
      section: input.section ?? null,
      passMark: input.passMark,
      isDefault: input.isDefault ?? false,
    })
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'GRADING_SCHEME_CREATED',
    entityType: 'grading_schemes',
    entityId: created!.id,
    newValue: input,
    ip,
  });

  return created!;
}

export async function getGradingScheme(auth: AuthenticatedUser, id: string) {
  assertPermission(auth, READ);

  const [scheme] = await db.select().from(gradingSchemes).where(eq(gradingSchemes.id, id)).limit(1);
  if (!scheme) throw new NotFoundError('Grading scheme');

  const components = await db
    .select()
    .from(assessmentComponents)
    .where(eq(assessmentComponents.schemeId, id))
    .orderBy(asc(assessmentComponents.position));

  const boundaries = await db
    .select()
    .from(gradeBoundaries)
    .where(eq(gradeBoundaries.schemeId, id))
    .orderBy(sql`min_score desc`);

  return { ...scheme, components, boundaries };
}

export async function updateGradingScheme(
  auth: AuthenticatedUser,
  id: string,
  input: { name?: string; section?: string | null; passMark?: number; isDefault?: boolean },
  ip: string | null,
) {
  assertPermission(auth, MANAGE);

  if (input.isDefault) {
    await db.update(gradingSchemes).set({ isDefault: false });
  }

  const [updated] = await db
    .update(gradingSchemes)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.section !== undefined ? { section: (input.section as typeof gradingSchemes.$inferInsert.section) } : {}),
      ...(input.passMark !== undefined ? { passMark: input.passMark } : {}),
      ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
    })
    .where(eq(gradingSchemes.id, id))
    .returning();

  if (!updated) throw new NotFoundError('Grading scheme');

  await writeAudit({
    actorId: auth.userId,
    action: 'GRADING_SCHEME_UPDATED',
    entityType: 'grading_schemes',
    entityId: id,
    newValue: input,
    ip,
  });

  return updated;
}

/* --------------------------- Components -------------------------------- */

export async function listSchemeComponents(auth: AuthenticatedUser, schemeId: string) {
  assertPermission(auth, READ);
  return db
    .select()
    .from(assessmentComponents)
    .where(eq(assessmentComponents.schemeId, schemeId))
    .orderBy(asc(assessmentComponents.position));
}

export async function addAssessmentComponent(
  auth: AuthenticatedUser,
  schemeId: string,
  input: { name: string; maxScore: number; position: number },
  ip: string | null,
) {
  assertPermission(auth, MANAGE);

  const [created] = await db
    .insert(assessmentComponents)
    .values({ ...input, schemeId })
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'ASSESSMENT_COMPONENT_ADDED',
    entityType: 'assessment_components',
    entityId: created!.id,
    newValue: input,
    ip,
  });

  return created!;
}

export async function updateAssessmentComponent(
  auth: AuthenticatedUser,
  id: string,
  input: { name?: string; maxScore?: number; position?: number },
  ip: string | null,
) {
  assertPermission(auth, MANAGE);

  const [updated] = await db
    .update(assessmentComponents)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.maxScore !== undefined ? { maxScore: input.maxScore } : {}),
      ...(input.position !== undefined ? { position: input.position } : {}),
    })
    .where(eq(assessmentComponents.id, id))
    .returning();

  if (!updated) throw new NotFoundError('Assessment component');

  await writeAudit({
    actorId: auth.userId,
    action: 'ASSESSMENT_COMPONENT_UPDATED',
    entityType: 'assessment_components',
    entityId: id,
    newValue: input,
    ip,
  });

  return updated;
}

export async function deleteAssessmentComponent(auth: AuthenticatedUser, id: string, ip: string | null) {
  assertPermission(auth, MANAGE);

  const [deleted] = await db.delete(assessmentComponents).where(eq(assessmentComponents.id, id)).returning();
  if (!deleted) throw new NotFoundError('Assessment component');

  await writeAudit({
    actorId: auth.userId,
    action: 'ASSESSMENT_COMPONENT_DELETED',
    entityType: 'assessment_components',
    entityId: id,
    ip,
  });

  return deleted;
}

/* ---------------------------- Boundaries -------------------------------- */

export async function listSchemeBoundaries(auth: AuthenticatedUser, schemeId: string) {
  assertPermission(auth, READ);
  return db
    .select()
    .from(gradeBoundaries)
    .where(eq(gradeBoundaries.schemeId, schemeId))
    .orderBy(sql`min_score desc`);
}

export async function addGradeBoundary(
  auth: AuthenticatedUser,
  schemeId: string,
  input: { grade: string; minScore: number; maxScore: number; remark?: string | null },
  ip: string | null,
) {
  assertPermission(auth, MANAGE);

  if (input.minScore > input.maxScore) {
    throw new BadRequestError('A grade boundary\u2019s minimum cannot exceed its maximum.');
  }

  // Boundaries must not overlap so every score maps to exactly one grade.
  const existing = await db.select().from(gradeBoundaries).where(eq(gradeBoundaries.schemeId, schemeId));
  for (const boundary of existing) {
    const overlaps =
      input.minScore <= boundary.maxScore && input.maxScore >= boundary.minScore;
    if (overlaps) {
      throw new BadRequestError(
        `This range overlaps grade "${boundary.grade}" (${boundary.minScore}-${boundary.maxScore}).`,
      );
    }
  }

  const [created] = await db
    .insert(gradeBoundaries)
    .values({ ...input, remark: input.remark ?? null, schemeId })
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'GRADE_BOUNDARY_ADDED',
    entityType: 'grade_boundaries',
    entityId: created!.id,
    newValue: input,
    ip,
  });

  return created!;
}

export async function updateGradeBoundary(
  auth: AuthenticatedUser,
  id: string,
  input: { grade?: string; minScore?: number; maxScore?: number; remark?: string | null },
  ip: string | null,
) {
  assertPermission(auth, MANAGE);

  const [existing] = await db.select().from(gradeBoundaries).where(eq(gradeBoundaries.id, id)).limit(1);
  if (!existing) throw new NotFoundError('Grade boundary');

  const minScore = input.minScore ?? existing.minScore;
  const maxScore = input.maxScore ?? existing.maxScore;
  if (minScore > maxScore) {
    throw new BadRequestError('A grade boundary\u2019s minimum cannot exceed its maximum.');
  }

  const [updated] = await db
    .update(gradeBoundaries)
    .set({
      ...(input.grade !== undefined ? { grade: input.grade } : {}),
      ...(input.minScore !== undefined ? { minScore: input.minScore } : {}),
      ...(input.maxScore !== undefined ? { maxScore: input.maxScore } : {}),
      ...(input.remark !== undefined ? { remark: input.remark } : {}),
    })
    .where(eq(gradeBoundaries.id, id))
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'GRADE_BOUNDARY_UPDATED',
    entityType: 'grade_boundaries',
    entityId: id,
    newValue: input,
    ip,
  });

  return updated;
}

export async function deleteGradeBoundary(auth: AuthenticatedUser, id: string, ip: string | null) {
  assertPermission(auth, MANAGE);

  const [deleted] = await db.delete(gradeBoundaries).where(eq(gradeBoundaries.id, id)).returning();
  if (!deleted) throw new NotFoundError('Grade boundary');

  await writeAudit({
    actorId: auth.userId,
    action: 'GRADE_BOUNDARY_DELETED',
    entityType: 'grade_boundaries',
    entityId: id,
    ip,
  });

  return deleted;
}

/* -------------------------- Behaviour traits ----------------------------- */

export async function listBehaviourTraits(auth: AuthenticatedUser) {
  assertPermission(auth, READ);
  return db.select().from(behaviourTraits).orderBy(asc(behaviourTraits.position));
}

export async function createBehaviourTrait(
  auth: AuthenticatedUser,
  input: { name: string; category: 'AFFECTIVE' | 'PSYCHOMOTOR'; position: number },
  ip: string | null,
) {
  assertPermission(auth, MANAGE);

  const [created] = await db.insert(behaviourTraits).values(input).returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'BEHAVIOUR_TRAIT_CREATED',
    entityType: 'behaviour_traits',
    entityId: created!.id,
    newValue: input,
    ip,
  });

  return created!;
}

export async function updateBehaviourTrait(
  auth: AuthenticatedUser,
  id: string,
  input: { name?: string; category?: 'AFFECTIVE' | 'PSYCHOMOTOR'; position?: number; isActive?: boolean },
  ip: string | null,
) {
  assertPermission(auth, MANAGE);

  const [updated] = await db
    .update(behaviourTraits)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.position !== undefined ? { position: input.position } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    })
    .where(eq(behaviourTraits.id, id))
    .returning();

  if (!updated) throw new NotFoundError('Behaviour trait');

  await writeAudit({
    actorId: auth.userId,
    action: 'BEHAVIOUR_TRAIT_UPDATED',
    entityType: 'behaviour_traits',
    entityId: id,
    newValue: input,
    ip,
  });

  return updated;
}
