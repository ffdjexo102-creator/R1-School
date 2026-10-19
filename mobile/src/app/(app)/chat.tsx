/**
 * Chat — reserved for Agent 2.
 *
 * The data layer already exists (`get_or_create_direct_room`, group rooms and
 * messages in Supabase); the screens are Agent 2's. The copy says so.
 */

import React from 'react';

import { Screen } from '@/design/components/Screen';
import { FeaturePlaceholder } from '@/components/FeaturePlaceholder';
import { useI18n } from '@/lib/i18n/provider';

export default function ChatScreen() {
  const { t } = useI18n();
  return (
    <Screen scroll>
      <FeaturePlaceholder featureId="chat" body={t('chat.reserved')} />
    </Screen>
  );
}