import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { markAllNotificationsRead } from '@/services/communications/communications.service';

export async function POST(request: Request) {
  try {
    const auth = await requireAuth();
    void getClientIp(request);
    await markAllNotificationsRead(auth);
    return successResponse({ ok: true }, { message: 'All notifications marked as read' });
  } catch (error) {
    return errorResponse(error);
  }
}
