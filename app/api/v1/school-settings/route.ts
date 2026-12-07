import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { updateSchoolSettingsSchema } from '@/dtos/settings/settings.dto';
import { getSchoolSettings, updateSchoolSettings } from '@/services/ops/settings.service';

export async function GET() {
  try {
    const auth = await requireAuth();
    const settings = await getSchoolSettings(auth);
    return successResponse(settings);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, updateSchoolSettingsSchema);
    const settings = await updateSchoolSettings(
      auth,
      {
        name: dto.schoolName,
        motto: dto.motto ?? undefined,
        address: dto.address ?? undefined,
        phone: dto.phone ?? undefined,
        email: dto.email ?? undefined,
        reportFooter: dto.reportFooter ?? undefined,
        privacyNotice: dto.privacyNotice ?? undefined,
      },
      getClientIp(request),
    );
    return successResponse(settings, { message: 'School settings updated' });
  } catch (error) {
    return errorResponse(error);
  }
}
