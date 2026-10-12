import React from 'react';
import SubscriptionsClient from './SubscriptionsClient';

export const metadata = { title: 'Subscriptions | R1Tube' };
export const dynamic = 'force-dynamic';

export default function R1TubeSubscriptionsPage() {
  return <SubscriptionsClient />;
}
