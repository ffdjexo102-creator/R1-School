import React from 'react';
import HistoryClient from './HistoryClient';

export const metadata = { title: 'History | R1Tube' };
export const dynamic = 'force-dynamic';

export default function R1TubeHistoryPage() {
  return <HistoryClient />;
}
