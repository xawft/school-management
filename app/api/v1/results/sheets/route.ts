import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { createdResponse, errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { createResultSheetSchema } from '@/dtos/results/results.dto';
import { createResultSheet, listResultSheets } from '@/services/academics/results.service';

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const url = new URL(request.url);
    const sheets = await listResultSheets(auth, {
      termId: url.searchParams.get('termId') ?? undefined,
      classId: url.searchParams.get('classId') ?? undefined,
      status: url.searchParams.get('status') ?? undefined,
    });
    return successResponse(sheets);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, createResultSheetSchema);
    const sheet = await createResultSheet(auth, dto, getClientIp(request));
    return createdResponse(sheet, 'Result sheet created');
  } catch (error) {
    return errorResponse(error);
  }
}
