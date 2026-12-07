import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { getPrincipalDashboard } from '@/services/ops/dashboards.service';

export async function GET() {
  try {
    await requireAuth();
    const data = await getPrincipalDashboard();
    return successResponse(data);
  } catch (error) {
    return errorResponse(error);
  }
}
