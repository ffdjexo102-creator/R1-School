/**
 * R1Tube library hub — the four personal collections in one place.
 *
 * The hub itself fetches nothing: each row pushes the route that owns its
 * endpoint, so the hub cannot show a stale count or an empty list that is
 * really a failed request. Order matches the web's sidebar.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Card, Divider, ListRow, Screen } from '@/design/components';
import { spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';
import { navigatePush } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';

export default function R1TubeLibraryScreen() {
  const { t } = useI18n();

  return (
    <Screen scroll>
      <AppText variant="small" tone="muted">
        {t('r1tube.home.libraryHint')}
      </AppText>

      <Card padded={false}>
        <ListRow
          leadingIcon="albums-outline"
          title={t('r1tube.nav.subscriptions')}
          subtitle={t('r1tube.subs.empty.body')}
          onPress={() => navigatePush(ROUTES.r1tubeSubscriptions)}
        />
        <Divider inset={spacing.lg} />
        <ListRow
          leadingIcon="time-outline"
          title={t('r1tube.nav.history')}
          subtitle={t('r1tube.history.empty.body')}
          onPress={() => navigatePush(ROUTES.r1tubeHistory)}
        />
        <Divider inset={spacing.lg} />
        <ListRow
          leadingIcon="thumbs-up-outline"
          title={t('r1tube.nav.liked')}
          subtitle={t('r1tube.liked.empty.body')}
          onPress={() => navigatePush(ROUTES.r1tubeLiked)}
        />
        <Divider inset={spacing.lg} />
        <ListRow
          leadingIcon="bookmark-outline"
          title={t('r1tube.nav.watchLater')}
          subtitle={t('r1tube.later.empty.body')}
          onPress={() => navigatePush(ROUTES.r1tubeLater)}
        />
      </Card>

      <View style={styles.spacer} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  spacer: { height: spacing.giant },
});
