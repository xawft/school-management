import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { createdResponse, errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { createFeeStructureSchema } from '@/dtos/finance/finance.dto';
import { createFeeStructure, listFeeStructures } from '@/services/finance/fees.service';

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    const structures = await listFeeStructures(auth, {
      termId: url.searchParams.get('termId') ?? undefined,
      levelId: url.searchParams.get('levelId') ?? undefined,
      status:
        status === 'DRAFT' || status === 'PUBLISHED' || status === 'ARCHIVED'
          ? status
          : undefined,
    });
    return successResponse(structures);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, createFeeStructureSchema);
    const structure = await createFeeStructure(auth, dto, getClientIp(request));
    return createdResponse(structure, { message: 'Fee structure created' });
  } catch (error) {
    return errorResponse(error);
  }
}
