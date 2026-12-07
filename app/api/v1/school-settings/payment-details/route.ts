import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { updatePaymentDetailsSchema } from '@/dtos/settings/settings.dto';
import { updatePaymentDetails } from '@/services/ops/settings.service';

export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, updatePaymentDetailsSchema);
    const details = await updatePaymentDetails(
      auth,
      {
        feeBankName: dto.bankName ?? undefined,
        feeAccountName: dto.accountName ?? undefined,
        feeAccountNumber: dto.accountNumber ?? undefined,
        feeBankInstructions: dto.instructions ?? undefined,
        paymentWhatsAppNumber: dto.whatsappNumber ?? undefined,
      },
      getClientIp(request),
    );
    return successResponse(details, { message: 'Payment details updated' });
  } catch (error) {
    return errorResponse(error);
  }
}
