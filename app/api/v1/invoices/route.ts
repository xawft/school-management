import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { listInvoices } from '@/services/finance/invoices.service';

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    const page = Number(url.searchParams.get('page') ?? '1');
    const limit = Number(url.searchParams.get('limit') ?? '25');

    const result = await listInvoices(auth, {
      studentId: url.searchParams.get('studentId') ?? undefined,
      termId: url.searchParams.get('termId') ?? undefined,
      status:
        status === 'UNPAID' || status === 'PART_PAID' || status === 'PAID' ? status : undefined,
      page: Number.isFinite(page) && page > 0 ? page : 1,
      limit: Number.isFinite(limit) && limit > 0 ? Math.min(limit, 100) : 25,
    });
    return successResponse(result.items, {
      meta: { total: result.total, page, limit },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
