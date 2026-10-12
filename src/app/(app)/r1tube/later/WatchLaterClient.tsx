'use client';

import React from 'react';
import { LibraryPage } from '@/components/r1tube/LibraryPage';

export default function R1TubeWatchLaterPage() {
  return (
    <LibraryPage
      titleKey="r1tube.nav.watchLater"
      endpoint="/api/r1tube/saved"
      emptyTitleKey="r1tube.later.empty.title"
      emptyBodyKey="r1tube.later.empty.body"
      actionHref="/r1tube"
      actionLabelKey="r1tube.later.empty.action"
    />
  );
}
