/**
 * Bottom tabs — the five primary destinations.
 *
 * Labels resolve from the same `nav.*` catalogue keys the web registry uses, so
 * a destination is named once across both clients. Icons are the shared Ionicons
 * set; active/inactive tints come from the theme.
 */

import React from 'react';
import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';

import { Icon, type IconName } from '@/design/components/Icon';
import { useTheme } from '@/design/theme';
import { useI18n } from '@/lib/i18n/provider';

/**
 * React Navigation hands the icon renderer a `ColorValue | null`; Ionicons wants
 * a plain string, so a non-string value simply falls back to the component's own
 * themed default rather than being coerced.
 */
function tabIcon(name: IconName) {
  // Named (not an anonymous arrow) so it has a displayName for React DevTools
  // and satisfies `react/display-name`.
  function TabBarIcon({ color, size }: { color: ColorValue | null; size: number }) {
    return <Icon name={name} size={size} color={typeof color === 'string' ? color : undefined} />;
  }
  return TabBarIcon;
}

export const unstable_settings = {
  initialRouteName: 'community',
};

export default function TabsLayout() {
  const theme = useTheme().theme;
  const { t } = useI18n();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.accentText,
        tabBarInactiveTintColor: theme.textFaint,
        tabBarStyle: {
          backgroundColor: theme.chrome,
          borderTopColor: theme.border,
          borderTopWidth: 1,
        },
        tabBarLabelStyle: { fontSize: 11 },
        sceneStyle: { backgroundColor: theme.background },
      }}>
      <Tabs.Screen
        name="community"
        options={{ title: t('nav.community'), tabBarIcon: tabIcon('people-outline') }}
      />
      <Tabs.Screen
        name="dashboard"
        options={{ title: t('nav.dashboard'), tabBarIcon: tabIcon('grid-outline') }}
      />
      <Tabs.Screen
        name="lessons"
        options={{ title: t('nav.lessons'), tabBarIcon: tabIcon('school-outline') }}
      />
      <Tabs.Screen
        name="assistant"
        options={{
          title: t('nav.aiTutor'),
          tabBarIcon: tabIcon('chatbubbles-outline'),
          tabBarHideOnKeyboard: true,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{ title: t('nav.profile'), tabBarIcon: tabIcon('person-outline') }}
      />
    </Tabs>
  );
}