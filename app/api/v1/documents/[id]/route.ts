import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { deleteStudentDocument, getDocumentForRead } from '@/services/documents/documents.service';

export async function GET(
  _request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const doc = await getDocumentForRead(auth, context.params.id);
    return successResponse({
      id: doc.id,
      studentId: doc.studentId,
      documentType: doc.documentType,
      title: doc.title,
      contentType: doc.contentType,
      sizeBytes: doc.sizeBytes,
      createdAt: doc.createdAt,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    await deleteStudentDocument(auth, context.params.id, getClientIp(request));
    return successResponse({ ok: true }, { message: 'Document deleted' });
  } catch (error) {
    return errorResponse(error);
  }
}
