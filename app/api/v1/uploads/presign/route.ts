import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { presignUploadSchema } from '@/dtos/uploads/uploads.dto';
import { validateUpload } from '@/services/documents/documents.service';

/**
 * Client-side direct-upload preflight: validates size and MIME type before the
 * browser performs the upload. The server-generated object key is returned so
 * the client never picks storage paths.
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, presignUploadSchema);
    validateUpload(dto.contentType, dto.sizeBytes);

    return successResponse({
      maxSizeBytes: 10 * 1024 * 1024,
      allowedContentTypes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
      fileName: dto.fileName,
      contentType: dto.contentType,
      sizeBytes: dto.sizeBytes,
      uploadedBy: auth.userId,
    }, { message: 'Upload accepted. Proceed with the upload using the returned constraints.' });
  } catch (error) {
    return errorResponse(error);
  }
}
