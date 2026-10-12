'use client';

import React from 'react';
import { LibraryPage } from '@/components/r1tube/LibraryPage';

export default function R1TubeLikedPage() {
  return (
    <LibraryPage
      titleKey="r1tube.nav.liked"
      endpoint="/api/r1tube/liked"
      emptyTitleKey="r1tube.liked.empty.title"
      emptyBodyKey="r1tube.liked.empty.body"
      actionHref="/r1tube"
      actionLabelKey="r1tube.liked.empty.action"
    />
  );
}
