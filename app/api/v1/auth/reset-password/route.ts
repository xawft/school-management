import type { NextRequest } from 'next/server';

import { BadRequestError } from '@/common/errors/api-error';
import { errorResponse } from '@/common/http/responses';

/**
 * This system intentionally has no self-service email-link reset tokens: the
 * schema has no token store, and the supported recovery workflow is the
 * admin-mediated password request (POST /api/v1/auth/forgot-password, resolved
 * by an administrator under /api/v1/auth/password-requests). This endpoint
 * exists so clients get an explicit, honest answer instead of a 404.
 */
export async function POST(_request: NextRequest) {
  try {
    throw new BadRequestError(
      'Self-service password reset links are not used. Parents should submit a password request via POST /api/v1/auth/forgot-password; staff and students should contact the school administrator.',
    );
  } catch (error) {
    return errorResponse(error);
  }
}
