import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { archiveFeeStructure } from '@/services/finance/fees.service';

export async function POST(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const structure = await archiveFeeStructure(auth, context.params.id, getClientIp(request));
    return successResponse(structure, { message: 'Fee structure archived' });
  } catch (error) {
    return errorResponse(error);
  }
}
