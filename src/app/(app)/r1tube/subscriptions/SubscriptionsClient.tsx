'use client';

import React from 'react';
import { LibraryPage } from '@/components/r1tube/LibraryPage';

export default function R1TubeSubscriptionsPage() {
  return (
    <LibraryPage
      titleKey="r1tube.nav.subscriptions"
      endpoint="/api/r1tube/subscriptions"
      emptyTitleKey="r1tube.subs.empty.title"
      emptyBodyKey="r1tube.subs.empty.body"
      actionHref="/r1tube"
      actionLabelKey="r1tube.subs.empty.action"
    />
  );
}
