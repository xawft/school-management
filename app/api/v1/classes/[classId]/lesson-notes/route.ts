import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { listLessonNotes } from '@/services/academics/lesson-notes.service';

export async function GET(
  request: NextRequest,
  context: { params: { classId: string } },
) {
  try {
    const auth = await requireAuth();
    const notes = await listLessonNotes(auth, { classId: context.params.classId });
    return successResponse(notes);
  } catch (error) {
    return errorResponse(error);
  }
}
