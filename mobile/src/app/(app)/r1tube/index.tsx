/**
 * R1Tube home — discovery.
 *
 * Search, subject, level and sort are the same four dimensions the web home
 * uses, and every change refetches from page 1 through `useVideoFeed`. The
 * cards come from the server with their access verdict already resolved, so
 * this screen never promises playback the watch page would deny.
 *
 * Typing is debounced rather than firing a request per keystroke; submitting
 * the keyboard action flushes immediately. The timer is cleared on unmount so
 * a fast back-navigation cannot set state on a gone screen.
 */

import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, ChipRow, Screen, TextField, type ChipOption } from '@/design/components';
import { spacing } from '@/design/tokens';
import { EDUCATION_LEVELS, SORT_ORDER, SUBJECTS } from '@/features/r1tube/constants';
import { IconAction } from '@/features/r1tube/components/IconAction';
import { VideoFeedList } from '@/features/r1tube/components/VideoFeedList';
import { listVideos } from '@/features/r1tube/r1tube-api';
import type { PublicVideo, SortOrder } from '@/features/r1tube/types';
import { useVideoFeed } from '@/features/r1tube/use-video-feed';
import { useI18n } from '@/lib/i18n/provider';
import type { MessageKey } from '@/lib/i18n/messages';
import { navigatePush } from '@/lib/routing/navigation';
import { ROUTES, r1tubeVideoPath } from '@/lib/routing/routes';

const SORT_LABEL: Record<SortOrder, MessageKey> = {
  newest: 'r1tube.sort.newest',
  popular: 'r1tube.sort.popular',
  price_asc: 'r1tube.sort.priceAsc',
  price_desc: 'r1tube.sort.priceDesc',
};

export default function R1TubeHomeScreen() {
  const { t, direction } = useI18n();

  /** What the field shows. */
  const [query, setQuery] = useState('');
  /** What the last request used (debounced). */
  const [search, setSearch] = useState('');
  const [subject, setSubject] = useState('');
  const [level, setLevel] = useState('');
  const [sort, setSort] = useState<SortOrder>('newest');

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const changeQuery = (value: string) => {
    setQuery(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSearch(value.trim()), 400);
  };

  const submitSearch = () => {
    if (timer.current) clearTimeout(timer.current);
    setSearch(query.trim());
  };

  const clearFilters = () => {
    if (timer.current) clearTimeout(timer.current);
    setQuery('');
    setSearch('');
    setSubject('');
    setLevel('');
    setSort('newest');
  };

  const filtersActive = Boolean(search || subject || level) || sort !== 'newest';

  const feed = useVideoFeed<PublicVideo>(
    (page, signal) =>
      listVideos(
        {
          q: search,
          subject,
          educationLevel: level,
          sort,
          page,
          limit: 24,
        },
        signal,
      ),
    [search, subject, level, sort],
    { map: (video) => ({ video }) },
  );

  const subjectOptions: ChipOption<string>[] = [
    { value: '', label: t('r1tube.filter.allSubjects') },
    ...SUBJECTS.map((item) => ({ value: item, label: item })),
  ];
  const levelOptions: ChipOption<string>[] = [
    { value: '', label: t('r1tube.filter.allLevels') },
    ...EDUCATION_LEVELS.map((item) => ({ value: item.value, label: item.label })),
  ];
  const sortOptions: ChipOption<SortOrder>[] = SORT_ORDER.map((item) => ({
    value: item,
    label: t(SORT_LABEL[item]),
  }));

  const header = (
    <View style={styles.header}>
      <View style={[styles.intro, { flexDirection: direction.row }]}>
        <AppText variant="small" tone="muted" style={styles.tagline}>
          {t('r1tube.tagline')}
        </AppText>
        <IconAction
          icon="library-outline"
          label={t('r1tube.home.library')}
          onPress={() => navigatePush(ROUTES.r1tubeLibrary)}
        />
      </View>

      <TextField
        label={t('r1tube.search.button')}
        placeholder={t('r1tube.search.placeholder')}
        value={query}
        onChangeText={changeQuery}
        onSubmitEditing={submitSearch}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
        leadingIcon="search-outline"
      />

      <ChipRow options={subjectOptions} value={subject} onChange={setSubject} />
      <ChipRow options={levelOptions} value={level} onChange={setLevel} />
      <ChipRow options={sortOptions} value={sort} onChange={setSort} />
    </View>
  );

  return (
    <Screen padded={false}>
      <VideoFeedList
        feed={feed}
        header={header}
        emptyTitle={t('r1tube.empty.title')}
        emptyBody={t('r1tube.empty.body')}
        emptyAction={
          filtersActive
            ? { label: t('r1tube.filter.clear'), onPress: clearFilters }
            : undefined
        }
        onPressVideo={(entry) => navigatePush(r1tubeVideoPath(entry.video.id))}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.md },
  intro: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  tagline: { flex: 1 },
});
