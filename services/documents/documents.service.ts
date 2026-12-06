import 'server-only';

import { randomUUID } from 'node:crypto';

import { CloudflareR2Provider } from '@/providers/storage/r2.provider';
import { and, desc, eq } from 'drizzle-orm';

import { assertPermission, PERMISSIONS } from '@/common/guards/permissions';
import { BadRequestError, ForbiddenError, NotFoundError } from '@/common/errors/api-error';
import type { AuthenticatedUser } from '@/common/auth/session';
import { writeAudit } from '@/common/audit/audit';
import { db } from '@/db';
import { parents, studentDocuments, studentGuardians, students } from '@/db/schema';

const ALLOWED_MIME = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);
const MAX_SIZE_BYTES = 10 * 1024 * 1024;

let r2Singleton: CloudflareR2Provider | null = null;
function storage(): CloudflareR2Provider {
  if (!r2Singleton) r2Singleton = new CloudflareR2Provider();
  return r2Singleton;
}

export type UploadActor =
  | { kind: 'STAFF' }
  | { kind: 'PARENT'; parentId: string }
  | { kind: 'STUDENT'; studentId: string };

async function assertCanManageStudentDocuments(auth: AuthenticatedUser, studentId: string) {
  if (auth.permissions.includes(PERMISSIONS.DOCUMENTS_MANAGE)) return;
  throw new ForbiddenError('You do not have permission to manage this student\u2019s documents.');
}

async function assertCanReadStudentDocuments(auth: AuthenticatedUser, studentId: string) {
  if (auth.permissions.includes(PERMISSIONS.STUDENTS_READ)) return;

  if (auth.permissions.includes('students.self')) {
    const [own] = await db
      .select({ id: students.id })
      .from(students)
      .where(and(eq(students.id, studentId), eq(students.userId, auth.userId)))
      .limit(1);
    if (own) return;
  }

  const [linked] = await db
    .select({ parentId: parents.id })
    .from(studentGuardians)
    .innerJoin(parents, eq(studentGuardians.parentId, parents.id))
    .where(and(eq(studentGuardians.studentId, studentId), eq(parents.userId, auth.userId)))
    .limit(1);
  if (linked) return;

  throw new ForbiddenError('You do not have permission to view this student\u2019s documents.');
}

export function validateUpload(contentType: string, sizeBytes: number) {
  if (!ALLOWED_MIME.has(contentType)) {
    throw new BadRequestError('Only PDF, JPEG, PNG and WebP files are allowed.');
  }
  if (sizeBytes <= 0 || sizeBytes > MAX_SIZE_BYTES) {
    throw new BadRequestError('Files must be between 1 byte and 10 MB.');
  }
}

/** Opaque server-generated key; client paths are never used for authorization. */
export function buildObjectKey(studentId: string): string {
  return `student-documents/${studentId}/${randomUUID()}`;
}

export async function presignDownloadUrl(fileKey: string, expiresInSeconds = 300) {
  return storage().createSignedDownloadUrl(fileKey, expiresInSeconds);
}

export async function uploadStudentDocument(
  auth: AuthenticatedUser,
  studentId: string,
  file: { bytes: Uint8Array; contentType: string; sizeBytes: number },
  meta: { documentType: string; title: string },
  ip: string | null,
) {
  await assertCanManageStudentDocuments(auth, studentId);
  validateUpload(file.contentType, file.sizeBytes);

  const key = buildObjectKey(studentId);
  await storage().upload({ key, body: file.bytes, contentType: file.contentType });

  const [created] = await db
    .insert(studentDocuments)
    .values({
      studentId,
      documentType: meta.documentType,
      title: meta.title,
      fileKey: key,
      contentType: file.contentType,
      sizeBytes: file.sizeBytes,
      uploadedBy: auth.userId,
    })
    .returning();

  await writeAudit({
    actorId: auth.userId,
    action: 'DOCUMENT_UPLOADED',
    entityType: 'student_documents',
    entityId: created!.id,
    newValue: { studentId, documentType: meta.documentType, fileKey: key },
    ip,
  });

  return created!;
}

export async function listStudentDocuments(auth: AuthenticatedUser, studentId: string) {
  await assertCanReadStudentDocuments(auth, studentId);

  return db
    .select({
      id: studentDocuments.id,
      documentType: studentDocuments.documentType,
      title: studentDocuments.title,
      contentType: studentDocuments.contentType,
      sizeBytes: studentDocuments.sizeBytes,
      createdAt: studentDocuments.createdAt,
    })
    .from(studentDocuments)
    .where(eq(studentDocuments.studentId, studentId))
    .orderBy(desc(studentDocuments.createdAt));
}

export async function getDocumentForRead(auth: AuthenticatedUser, id: string) {
  const [doc] = await db
    .select()
    .from(studentDocuments)
    .where(eq(studentDocuments.id, id))
    .limit(1);
  if (!doc) throw new NotFoundError('Document');

  await assertCanReadStudentDocuments(auth, doc.studentId);
  await writeAudit({
    actorId: auth.userId,
    action: 'DOCUMENT_ACCESSED',
    entityType: 'student_documents',
    entityId: doc.id,
    newValue: { fileKey: doc.fileKey },
  });

  return doc;
}

export async function getDocumentDownloadUrl(auth: AuthenticatedUser, id: string) {
  const doc = await getDocumentForRead(auth, id);
  const url = await presignDownloadUrl(doc.fileKey);
  return { fileName: doc.title, contentType: doc.contentType, url };
}

export async function deleteStudentDocument(
  auth: AuthenticatedUser,
  id: string,
  ip: string | null,
) {
  assertPermission(auth, PERMISSIONS.DOCUMENTS_MANAGE);

  const [doc] = await db
    .select()
    .from(studentDocuments)
    .where(eq(studentDocuments.id, id))
    .limit(1);
  if (!doc) throw new NotFoundError('Document');

  await storage().delete(doc.fileKey);
  await db.delete(studentDocuments).where(eq(studentDocuments.id, id));

  await writeAudit({
    actorId: auth.userId,
    action: 'DOCUMENT_DELETED',
    entityType: 'student_documents',
    entityId: id,
    oldValue: { studentId: doc.studentId, fileKey: doc.fileKey, title: doc.title },
    ip,
  });
}
