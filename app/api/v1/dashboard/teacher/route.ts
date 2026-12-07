import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { getTeacherDashboard } from '@/services/ops/dashboards.service';

export async function GET() {
  try {
    const data = await getTeacherDashboard();
    return successResponse(data);
  } catch (error) {
    return errorResponse(error);
  }
}
