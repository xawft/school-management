import type { NextRequest } from 'next/server';

import { BadRequestError } from '@/common/errors/api-error';
import { errorResponse } from '@/common/http/responses';

/**
 * No reset tokens are issued in this system: password recovery is resolved by
 * an administrator through the password-requests workflow, so there is no
 * token to verify. This endpoint returns an explicit error rather than a 404.
 */
export async function POST(_request: NextRequest) {
  try {
    throw new BadRequestError(
      'Reset tokens are not issued. Password recovery requests are reviewed and resolved by the school administrator.',
    );
  } catch (error) {
    return errorResponse(error);
  }
}
