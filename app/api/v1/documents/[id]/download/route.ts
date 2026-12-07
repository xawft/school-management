import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { getDocumentDownloadUrl } from '@/services/documents/documents.service';

export async function GET(
  _request: Request,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const download = await getDocumentDownloadUrl(auth, context.params.id);
    return successResponse(download);
  } catch (error) {
    return errorResponse(error);
  }
}
