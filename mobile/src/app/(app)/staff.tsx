/**
 * Faculty & Admin hub — role-gated operational overview for teachers and admins.
 *
 * Reads the real `projects` evaluation queue and `reports` count under RLS,
 * and opens full web operational consoles (Teacher Dashboard, R1Tube Studio,
 * Admin Console) in the in-app browser when needed.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

import {
  AppText,
  Badge,
  Card,
  Divider,
  ListRow,
  Screen,
  SectionHeader,
  SkeletonList,
  StateView,
} from '@/design/components';
import { spacing } from '@/design/tokens';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useAsyncData } from '@/lib/hooks/useAsyncData';
import { useI18n } from '@/lib/i18n/provider';
import { API_ORIGIN, IS_API_ORIGIN_CONFIGURED } from '@/lib/supabase/env';
import {
  getOpenReportsCount,
  getTeacherEvaluationQueue,
  type StaffProjectItem,
} from '@/lib/supabase/social';

interface StaffData {
  projects: StaffProjectItem[];
  openReports: number;
}

export default function StaffScreen() {
  const { t, formatDate, formatNumber } = useI18n();
  const { user } = useAuth();
  const roles = user?.roles ?? [];
  const isTeacherOrAdmin =
    roles.includes('teacher') || roles.includes('admin') || roles.includes('super_admin');
  const isAdmin = roles.includes('admin') || roles.includes('super_admin');
  const userId = user?.id ?? null;

  const state = useAsyncData<StaffData>(
    async () => {
      const [projects, openReports] = await Promise.all([
        getTeacherEvaluationQueue(userId as string),
        isAdmin ? getOpenReportsCount().catch(() => 0) : Promise.resolve(0),
      ]);
      return { projects, openReports };
    },
    [userId, isAdmin],
    { enabled: Boolean(userId) && isTeacherOrAdmin },
  );

  if (!isTeacherOrAdmin) {
    return (
      <Screen center>
        <StateView kind="error" title={t('staff.title')} body={t('staff.forbidden')} />
      </Screen>
    );
  }

  const openWebPath = (path: string) => {
    if (!IS_API_ORIGIN_CONFIGURED) return;
    void WebBrowser.openBrowserAsync(`${API_ORIGIN}${path}`);
  };

  return (
    <Screen scroll refreshing={state.refreshing} onRefresh={state.reload}>
      <AppText variant="small" tone="muted" style={styles.subtitle}>
        {t('staff.subtitle')}
      </AppText>

      {isAdmin ? (
        <Card style={styles.reportCard}>
          <Badge
            label={t('staff.openReports', { count: formatNumber(state.data?.openReports ?? 0) })}
            tone={(state.data?.openReports ?? 0) > 0 ? 'warning' : 'success'}
          />
        </Card>
      ) : null}

      <SectionHeader title={t('staff.evaluationQueue')} style={styles.section} />
      {state.loading ? (
        <SkeletonList rows={3} />
      ) : state.error ? (
        <StateView kind="error" body={t(state.error.messageKey)} onRetry={state.reload} />
      ) : (state.data?.projects.length ?? 0) === 0 ? (
        <Card>
          <AppText variant="small" tone="muted" align="center">
            {t('staff.noProjects')}
          </AppText>
        </Card>
      ) : (
        <Card padded={false}>
          {(state.data?.projects ?? []).map((item, idx) => (
            <View key={item.id}>
              {idx > 0 ? <Divider inset={spacing.lg} /> : null}
              <ListRow
                title={item.title}
                subtitle={`${item.student_name} · ${item.submitted_at ? formatDate(item.submitted_at) : item.status}`}
                value={item.status}
                onPress={() => openWebPath('/teacher')}
              />
            </View>
          ))}
        </Card>
      )}

      <SectionHeader title={t('nav.staff')} style={styles.section} />
      <Card padded={false}>
        <ListRow
          title={t('staff.openTeacherWeb')}
          leadingIcon="clipboard-outline"
          onPress={() => openWebPath('/teacher')}
        />
        <Divider inset={spacing.lg} />
        <ListRow
          title={t('staff.openR1TubeStudio')}
          leadingIcon="videocam-outline"
          onPress={() => openWebPath('/teacher/r1tube')}
        />
        {isAdmin ? (
          <>
            <Divider inset={spacing.lg} />
            <ListRow
              title={t('staff.openAdminWeb')}
              leadingIcon="shield-checkmark-outline"
              onPress={() => openWebPath('/admin')}
            />
          </>
        ) : null}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  subtitle: { marginBottom: spacing.lg },
  reportCard: { marginBottom: spacing.md },
  section: { marginTop: spacing.xl, marginBottom: spacing.md },
});
