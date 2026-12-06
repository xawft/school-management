import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { updateLessonNoteSchema } from '@/dtos/lesson-notes/lesson-notes.dto';
import { updateLessonNote } from '@/services/academics/lesson-notes.service';

export async function PATCH(
  request: NextRequest,
  context: { params: { id: string } },
) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, updateLessonNoteSchema);
    const note = await updateLessonNote(auth, context.params.id, dto, getClientIp(request));
    return successResponse(note, { message: 'Lesson note updated' });
  } catch (error) {
    return errorResponse(error);
  }
}
