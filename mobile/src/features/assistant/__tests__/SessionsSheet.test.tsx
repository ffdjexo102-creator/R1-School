/**
 * SessionsSheet tests — date grouping buckets and rendering.
 */

import React from 'react';
import { describe, expect, it, jest } from '@jest/globals';
import { render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '@/design/theme';
import { I18nProvider } from '@/lib/i18n/provider';
import type { TutorConversation } from '@/lib/supabase/ai-tutor';

import { groupConversationsByDate, SessionsSheet } from '../SessionsSheet';

const INITIAL_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function makeConv(id: string, title: string, updatedAt: string): TutorConversation {
  return {
    id,
    title,
    persona: 'tutor',
    model_name: null,
    power_mode: null,
    metadata: {},
    created_at: updatedAt,
    updated_at: updatedAt,
  };
}

describe('groupConversationsByDate', () => {
  it('groups sessions into Today, Previous 7 days, and Earlier buckets', () => {
    const now = new Date('2026-11-25T12:00:00.000Z').getTime();
    const list = [
      makeConv('1', 'Today Chat', '2026-11-25T09:00:00.000Z'),
      makeConv('2', 'Three Days Ago', '2026-11-22T12:00:00.000Z'),
      makeConv('3', 'Last Month', '2026-10-15T12:00:00.000Z'),
    ];

    const sections = groupConversationsByDate(list, now);
    expect(sections.map((s) => s.titleKey)).toEqual([
      'assistant.today',
      'assistant.previous7Days',
      'assistant.earlier',
    ]);
    expect(sections[0].data[0].id).toBe('1');
    expect(sections[1].data[0].id).toBe('2');
    expect(sections[2].data[0].id).toBe('3');
  });
});

describe('SessionsSheet component', () => {
  it('renders grouped sections and session titles when visible', async () => {
    const nowIso = new Date().toISOString();
    const oldIso = '2025-01-10T10:00:00.000Z';
    const { getByText } = await render(
      <SafeAreaProvider initialMetrics={INITIAL_METRICS}>
        <ThemeProvider>
          <I18nProvider>
            <SessionsSheet
              visible
              conversations={[
                makeConv('1', 'Linear Algebra Help', nowIso),
                makeConv('2', 'Archive Chat', oldIso),
              ]}
              activeId="1"
              loading={false}
              error={null}
              onClose={jest.fn()}
              onRetry={jest.fn()}
              onNewChat={jest.fn()}
              onSelect={jest.fn()}
              onRename={jest.fn<() => void>()}
              onDelete={jest.fn<() => void>()}
            />
          </I18nProvider>
        </ThemeProvider>
      </SafeAreaProvider>,
    );

    expect(getByText('Today')).toBeTruthy();
    expect(getByText('Earlier')).toBeTruthy();
    expect(getByText('Linear Algebra Help')).toBeTruthy();
    expect(getByText('Archive Chat')).toBeTruthy();
  });
});
