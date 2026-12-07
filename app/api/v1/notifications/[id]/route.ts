import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { deleteNotification } from '@/services/communications/communications.service';

export async function DELETE(
  _request: Request,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    await deleteNotification(auth, context.params.id);
    return successResponse({ ok: true }, { message: 'Notification deleted' });
  } catch (error) {
    return errorResponse(error);
  }
}
