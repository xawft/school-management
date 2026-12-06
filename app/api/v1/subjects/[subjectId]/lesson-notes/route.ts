import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { errorResponse, successResponse } from '@/common/http/responses';
import { listLessonNotes } from '@/services/academics/lesson-notes.service';

export async function GET(
  request: NextRequest,
  context: { params: { subjectId: string } },
) {
  try {
    const auth = await requireAuth();
    const notes = await listLessonNotes(auth, { subjectId: context.params.subjectId });
    return successResponse(notes);
  } catch (error) {
    return errorResponse(error);
  }
}
