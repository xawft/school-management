import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { markNotificationRead } from '@/services/communications/communications.service';

export async function PATCH(
  request: Request,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    await markNotificationRead(auth, context.params.id);
    return successResponse({ ok: true }, { message: 'Notification marked as read' });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    await markNotificationRead(auth, context.params.id);
    return successResponse({ ok: true }, { message: 'Notification marked as read' });
  } catch (error) {
    return errorResponse(error);
  }
}
