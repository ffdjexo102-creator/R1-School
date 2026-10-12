'use client';

import React from 'react';
import { LibraryPage } from '@/components/r1tube/LibraryPage';
import type { PublicVideo } from '@/lib/r1tube/types';

export default function R1TubeHistoryPage() {
  return (
    <LibraryPage
      titleKey="r1tube.nav.history"
      endpoint="/api/r1tube/history"
      emptyTitleKey="r1tube.history.empty.title"
      emptyBodyKey="r1tube.history.empty.body"
      actionHref="/r1tube"
      actionLabelKey="r1tube.history.empty.action"
      extract={(data) => {
        const entries = Array.isArray(data.entries) ? data.entries : [];
        return entries
          .map((e) => (e as { video?: PublicVideo }).video)
          .filter((v): v is PublicVideo => !!v);
      }}
    />
  );
}
