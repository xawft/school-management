import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { getBursarDashboard } from '@/services/ops/dashboards.service';

export async function GET() {
  try {
    await requireAuth();
    const data = await getBursarDashboard();
    return successResponse(data);
  } catch (error) {
    return errorResponse(error);
  }
}
