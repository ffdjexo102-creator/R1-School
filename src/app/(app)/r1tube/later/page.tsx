import React from 'react';
import WatchLaterClient from './WatchLaterClient';

export const metadata = { title: 'Watch later | R1Tube' };
export const dynamic = 'force-dynamic';

export default function R1TubeWatchLaterPage() {
  return <WatchLaterClient />;
}
