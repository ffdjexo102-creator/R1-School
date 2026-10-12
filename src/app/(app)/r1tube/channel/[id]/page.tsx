import React from 'react';
import ChannelClient from './ChannelClient';

export const metadata = { title: 'Channel | R1Tube' };
export const dynamic = 'force-dynamic';

export default function R1TubeChannelPage() {
  return <ChannelClient />;
}
