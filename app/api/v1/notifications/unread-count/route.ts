import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { unreadNotificationCount } from '@/services/communications/communications.service';

export async function GET() {
  try {
    const auth = await requireAuth();
    const count = await unreadNotificationCount(auth);
    return successResponse({ count });
  } catch (error) {
    return errorResponse(error);
  }
}
