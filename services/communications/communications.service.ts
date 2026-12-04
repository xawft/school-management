import 'server-only';

import { and, desc, eq, isNull, sql } from 'drizzle-orm';

import { writeAudit } from '@/common/audit/audit';
import { BadRequestError, NotFoundError } from '@/common/errors/api-error';
import type { AuthenticatedUser } from '@/common/auth/session';
import { assertPermission, PERMISSIONS } from '@/common/guards/permissions';
import { db } from '@/db';
import {
  communicationRecipients,
  communications,
  notifications,
  parents,
  studentGuardians,
  students,
} from '@/db/schema';

export async function listNotifications(auth: AuthenticatedUser, limit = 50) {
  return db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, auth.userId))
    .orderBy(desc(notifications.createdAt))
    .limit(limit);
}

export async function unreadNotificationCount(auth: AuthenticatedUser) {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(eq(notifications.userId, auth.userId), isNull(notifications.readAt)));
  return row?.count ?? 0;
}

export async function markNotificationRead(auth: AuthenticatedUser, id: string) {
  // Users only ever touch their own notifications.
  const [updated] = await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.id, id), eq(notifications.userId, auth.userId)))
    .returning();
  if (!updated) throw new NotFoundError('Notification');
  return updated;
}

export async function markAllNotificationsRead(auth: AuthenticatedUser) {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, auth.userId), isNull(notifications.readAt)));
}

export async function deleteNotification(auth: AuthenticatedUser, id: string) {
  const [deleted] = await db
    .delete(notifications)
    .where(and(eq(notifications.id, id), eq(notifications.userId, auth.userId)))
    .returning();
  if (!deleted) throw new NotFoundError('Notification');
  return deleted;
}

/* ----------------------------- Communications ------------------------------ */

export async function listCommunications(auth: AuthenticatedUser) {
  assertPermission(auth, PERMISSIONS.COMMUNICATIONS_MANAGE);

  return db
    .select({
      id: communications.id,
      title: communications.title,
      message: communications.message,
      type: communications.type,
      targetType: communications.targetType,
      studentId: communications.studentId,
      classId: communications.classId,
      scheduledFor: communications.scheduledFor,
      sentAt: communications.sentAt,
      createdAt: communications.createdAt,
      recipientCount: sql<number>`(select count(*)::int from communication_recipients cr where cr.communication_id = ${communications.id})`,
    })
    .from(communications)
    .orderBy(desc(communications.createdAt))
    .limit(100);
}

export async function createCommunication(
  auth: AuthenticatedUser,
  input: {
    title: string;
    message: string;
    type: 'ALERT' | 'ANNOUNCEMENT' | 'REMINDER';
    targetType: 'INDIVIDUAL' | 'CLASS' | 'ALL_GUARDIANS';
    studentId?: string | null;
    classId?: string | null;
    scheduledFor?: string | null;
  },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.COMMUNICATIONS_MANAGE);

  const [created] = await db
    .insert(communications)
    .values({
      senderId: auth.userId,
      title: input.title,
      message: input.message,
      type: input.type,
      targetType: input.targetType,
      studentId: input.studentId ?? null,
      classId: input.classId ?? null,
      scheduledFor: input.scheduledFor ? new Date(input.scheduledFor) : null,
    })
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'COMMUNICATION_CREATED',
    entityType: 'communications',
    entityId: created!.id,
    newValue: { targetType: input.targetType },
    ip,
  });

  return created!;
}

export async function getCommunication(auth: AuthenticatedUser, id: string) {
  assertPermission(auth, PERMISSIONS.COMMUNICATIONS_MANAGE);

  const [row] = await db.select().from(communications).where(eq(communications.id, id)).limit(1);
  if (!row) throw new NotFoundError('Communication');

  const recipients = await listCommunicationRecipients(auth, id);
  return { ...row, recipients: recipients.items };
}

export async function updateCommunication(
  auth: AuthenticatedUser,
  id: string,
  input: { title?: string; message?: string; type?: string },
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.COMMUNICATIONS_MANAGE);

  const [existing] = await db.select().from(communications).where(eq(communications.id, id)).limit(1);
  if (!existing) throw new NotFoundError('Communication');
  if (existing.sentAt) throw new BadRequestError('A sent communication can no longer be edited.');

  const [updated] = await db
    .update(communications)
    .set({
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.message !== undefined ? { message: input.message } : {}),
      ...(input.type !== undefined ? { type: (input.type as typeof communications.$inferInsert.type) } : {}),
    })
    .where(eq(communications.id, id))
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'COMMUNICATION_UPDATED',
    entityType: 'communications',
    entityId: id,
    ip,
  });

  return updated!;
}

/** Resolves the recipient parents for a communication's target audience. */
async function resolveRecipients(input: {
  targetType: 'INDIVIDUAL' | 'CLASS' | 'ALL_GUARDIANS';
  studentId?: string | null;
  classId?: string | null;
}) {
  const selection = {
    parentId: parents.id,
    parentName: sql<string>`${parents.firstName} || ' ' || ${parents.lastName}`,
    studentId: students.id,
    email: parents.email,
  };

  if (input.targetType === 'INDIVIDUAL') {
    if (!input.studentId) throw new BadRequestError('An individual communication needs a student.');
    return db
      .select(selection)
      .from(studentGuardians)
      .innerJoin(parents, eq(parents.id, studentGuardians.parentId))
      .innerJoin(students, eq(students.id, studentGuardians.studentId))
      .where(eq(studentGuardians.studentId, input.studentId));
  }

  if (input.targetType === 'CLASS') {
    if (!input.classId) throw new BadRequestError('A class communication needs a class.');
    return db
      .select(selection)
      .from(studentGuardians)
      .innerJoin(parents, eq(parents.id, studentGuardians.parentId))
      .innerJoin(students, eq(students.id, studentGuardians.studentId))
      .where(
        sql`${studentGuardians.studentId} in (
          select e.student_id from enrollments e
          where e.class_id = ${input.classId} and e.status = 'ACTIVE'
        )`,
      );
  }

  return db
    .select(selection)
    .from(studentGuardians)
    .innerJoin(parents, eq(parents.id, studentGuardians.parentId))
    .innerJoin(students, eq(students.id, studentGuardians.studentId));
}

/** Sending creates in-app notifications first; email is queued separately. */
export async function sendCommunication(auth: AuthenticatedUser, id: string, ip: string | null) {
  assertPermission(auth, PERMISSIONS.COMMUNICATIONS_MANAGE);

  const result = await db.transaction(async (tx) => {
    const [communication] = await tx
      .select()
      .from(communications)
      .where(eq(communications.id, id))
      .for('update');
    if (!communication) throw new NotFoundError('Communication');
    if (communication.sentAt) throw new BadRequestError('This communication was already sent.');

    const recipients = await resolveRecipients({
      targetType: communication.targetType,
      studentId: communication.studentId,
      classId: communication.classId,
    });

    if (recipients.length === 0) {
      throw new BadRequestError('This communication has no recipients.');
    }

    // Deduplicate by parent (one in-app message per parent, one per parent+student).
    const seen = new Set<string>();
    const uniqueRecipients = recipients.filter((r) => {
      if (seen.has(r.parentId)) return false;
      seen.add(r.parentId);
      return true;
    });

    for (const recipient of uniqueRecipients) {
      const [parentUser] = await tx
        .select({ userId: parents.userId })
        .from(parents)
        .where(eq(parents.id, recipient.parentId))
        .limit(1);

      if (parentUser?.userId) {
        await tx.insert(notifications).values({
          userId: parentUser.userId,
          type: 'COMMUNICATION',
          title: communication.title,
          body: communication.message,
          linkPath: '/notifications',
        });
      }

      await tx.insert(communicationRecipients).values({
        communicationId: id,
        parentId: recipient.parentId,
        studentId: recipient.studentId,
        recipientName: recipient.parentName,
        recipientEmail: recipient.email,
        deliveryStatus: 'DELIVERED',
        deliveredAt: new Date(),
      });
    }

    const [updated] = await tx
      .update(communications)
      .set({ sentAt: new Date() })
      .where(eq(communications.id, id))
      .returning();

    return { communication: updated!, count: uniqueRecipients.length };
  });

  await writeAudit({
    actorId: auth.userId,
    action: 'COMMUNICATION_SENT',
    entityType: 'communications',
    entityId: id,
    newValue: { recipientCount: result.count },
    ip,
  });

  return result;
}

export async function scheduleCommunication(
  auth: AuthenticatedUser,
  id: string,
  scheduledFor: string,
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.COMMUNICATIONS_MANAGE);

  const [updated] = await db
    .update(communications)
    .set({ scheduledFor: new Date(scheduledFor) })
    .where(eq(communications.id, id))
    .returning();
  if (!updated) throw new NotFoundError('Communication');

  await writeAudit({
    actorId: auth.userId,
    action: 'COMMUNICATION_SCHEDULED',
    entityType: 'communications',
    entityId: id,
    newValue: { scheduledFor },
    ip,
  });

  return updated;
}

export async function cancelCommunication(auth: AuthenticatedUser, id: string, ip: string | null) {
  assertPermission(auth, PERMISSIONS.COMMUNICATIONS_MANAGE);

  const [updated] = await db
    .update(communications)
    .set({ scheduledFor: null })
    .where(and(eq(communications.id, id), isNull(communications.sentAt)))
    .returning();
  if (!updated) throw new BadRequestError('A sent communication cannot be cancelled.');

  await writeAudit({
    actorId: auth.userId,
    action: 'COMMUNICATION_CANCELLED',
    entityType: 'communications',
    entityId: id,
    ip,
  });

  return updated;
}

export async function listCommunicationRecipients(auth: AuthenticatedUser, id: string) {
  assertPermission(auth, PERMISSIONS.COMMUNICATIONS_MANAGE);

  const items = await db
    .select({
      id: communicationRecipients.id,
      parentId: communicationRecipients.parentId,
      studentId: communicationRecipients.studentId,
      recipientName: communicationRecipients.recipientName,
      deliveryStatus: communicationRecipients.deliveryStatus,
      deliveredAt: communicationRecipients.deliveredAt,
      readAt: communicationRecipients.readAt,
    })
    .from(communicationRecipients)
    .where(eq(communicationRecipients.communicationId, id))
    .orderBy(desc(communicationRecipients.createdAt));

  return { items };
}

export async function listParentCommunications(auth: AuthenticatedUser, parentId: string) {
  return db
    .select({
      id: communications.id,
      title: communications.title,
      message: communications.message,
      type: communications.type,
      sentAt: communications.sentAt,
      readAt: communicationRecipients.readAt,
    })
    .from(communicationRecipients)
    .innerJoin(communications, eq(communicationRecipients.communicationId, communications.id))
    .where(eq(communicationRecipients.parentId, parentId))
    .orderBy(desc(communications.createdAt))
    .limit(100);
}

