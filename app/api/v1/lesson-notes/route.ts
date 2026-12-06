import type { NextRequest } from 'next/server';

import { requireAuth } from '@/common/auth/session';
import { getClientIp } from '@/common/http/request';
import { createdResponse, errorResponse, successResponse } from '@/common/http/responses';
import { parseJsonBody } from '@/common/validation/parse';
import { createLessonNoteSchema, listLessonNotesQuerySchema } from '@/dtos/lesson-notes/lesson-notes.dto';
import { createLessonNote, listLessonNotes } from '@/services/academics/lesson-notes.service';

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const url = new URL(request.url);
    const query = listLessonNotesQuerySchema.parse({
      classId: url.searchParams.get('classId') ?? undefined,
      subjectId: url.searchParams.get('subjectId') ?? undefined,
      termId: url.searchParams.get('termId') ?? undefined,
    });
    const notes = await listLessonNotes(auth, query);
    return successResponse(notes);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const dto = await parseJsonBody(request, createLessonNoteSchema);
    const note = await createLessonNote(auth, dto, getClientIp(request));
    return createdResponse(note, 'Lesson note created');
  } catch (error) {
    return errorResponse(error);
  }
}
