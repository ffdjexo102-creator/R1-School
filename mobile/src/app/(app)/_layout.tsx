/**
 * App stack layout — the authenticated shell.
 *
 * `(tabs)` is the first screen (the five primary destinations); the detail
 * routes are pushed on top of it with a native header, which gives them a back
 * button, a title and platform back gestures for free. Header colours come from
 * the theme so the chrome matches the page in both light and dark.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';

import { InAppNotificationBanner } from '@/design/components';
import { useTheme } from '@/design/theme';
import { fontFamily } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';
import { NotificationsProvider } from '@/lib/notifications/NotificationsProvider';

export default function AppLayout() {
  const theme = useTheme().theme;
  const { t } = useI18n();

  return (
    <NotificationsProvider>
      <View style={styles.container}>
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: theme.chrome },
            headerTintColor: theme.text,
            headerTitleStyle: { color: theme.text, fontFamily: fontFamily.serif, fontSize: 18 },
            headerShadowVisible: false,
            headerBackButtonDisplayMode: 'minimal',
            contentStyle: { backgroundColor: theme.background },
          }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="courses" options={{ title: t('nav.courses') }} />
          <Stack.Screen name="assessments" options={{ title: t('nav.assessments') }} />
          <Stack.Screen name="lessons/new" options={{ title: t('lessons.newLesson') }} />
          <Stack.Screen name="lessons/[id]" options={{ title: t('lessons.readerTitle') }} />
          <Stack.Screen name="community/new" options={{ title: t('community.newPost') }} />
          <Stack.Screen name="community/[postId]" options={{ title: t('community.postTitle') }} />
          <Stack.Screen name="chat" options={{ title: t('nav.chat') }} />
          <Stack.Screen name="chat/new" options={{ title: t('chat.newChat') }} />
          <Stack.Screen name="chat/[roomId]" options={{ title: t('chat.threadTitle') }} />
          <Stack.Screen name="presentations" options={{ title: t('nav.presentations') }} />
          <Stack.Screen name="presentation/[id]" options={{ title: t('presentations.title') }} />
          <Stack.Screen name="r1tube/index" options={{ title: t('nav.r1tube') }} />
          <Stack.Screen name="r1tube/library" options={{ title: t('r1tube.home.library') }} />
          <Stack.Screen name="r1tube/[id]" options={{ title: t('nav.r1tube') }} />
          <Stack.Screen name="r1tube/channel/[id]" options={{ title: t('r1tube.channel.title') }} />
          <Stack.Screen name="r1tube/subscriptions" options={{ title: t('r1tube.nav.subscriptions') }} />
          <Stack.Screen name="r1tube/history" options={{ title: t('r1tube.nav.history') }} />
          <Stack.Screen name="r1tube/liked" options={{ title: t('r1tube.nav.liked') }} />
          <Stack.Screen name="r1tube/later" options={{ title: t('r1tube.nav.watchLater') }} />
          <Stack.Screen name="lab" options={{ title: t('nav.lab') }} />
          <Stack.Screen name="lab/[simId]" options={{ title: t('nav.lab') }} />
          <Stack.Screen name="notifications" options={{ title: t('nav.notifications') }} />
          <Stack.Screen name="staff" options={{ title: t('nav.staff') }} />
          <Stack.Screen name="progress" options={{ title: t('nav.progress') }} />
          <Stack.Screen name="plans" options={{ title: t('nav.plans') }} />
          <Stack.Screen name="settings" options={{ title: t('nav.settings') }} />
          <Stack.Screen name="update-password" options={{ title: t('auth.updatePasswordTitle') }} />
        </Stack>
        <InAppNotificationBanner />
      </View>
    </NotificationsProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
});
