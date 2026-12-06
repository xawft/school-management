import type { NextRequest } from 'next/server';

import { errorResponse, successResponse } from '@/common/http/responses';
import { processPaystackWebhook } from '@/services/finance/paystack.service';

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get('x-paystack-signature');

    const result = await processPaystackWebhook({ rawBody, signature });

    if (!result.accepted) {
      return successResponse(result, { message: 'Event rejected', status: 400 });
    }
    return successResponse(result, { message: 'Event processed' });
  } catch (error) {
    return errorResponse(error);
  }
}
