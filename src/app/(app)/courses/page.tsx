// ─── R1 Course Generator ─────────────────────────────────────────────────────
// Course, Dialogue, Quiz and Script as four generation workflows inside one
// generator. Same route, same shell, same document canvas.

import React from 'react';
import { CourseProvider } from '@/features/courses/store';
import { CourseWorkspace } from '@/features/courses/CourseWorkspace';

export default function CoursesPage() {
  return (
    <CourseProvider>
      <CourseWorkspace />
    </CourseProvider>
  );
}