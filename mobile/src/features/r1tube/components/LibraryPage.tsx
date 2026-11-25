/**
 * LibraryPage — the shared shell for Subscriptions, History, Watch later and
 * Liked videos.
 *
 * Each of those destinations is the same list with different copy and a
 * different endpoint, so the layout, the single FlatList, the empty state and
 * the video tap live here once. The route file owns the fetch and the copy;
 * the page title comes from the native stack header.
 */

import React from 'react';

import { Screen } from '@/design/components';
import { navigatePush } from '@/lib/routing/navigation';
import { r1tubeVideoPath } from '@/lib/routing/routes';

import type { VideoFeedEntry, VideoFeedState } from '../use-video-feed';
import { VideoFeedList } from './VideoFeedList';

export interface LibraryPageProps {
  feed: VideoFeedState;
  emptyTitle: string;
  emptyBody: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  /** Per-entry meta override, e.g. when a history entry was watched. */
  metaFor?: (entry: VideoFeedEntry) => string | undefined;
  /** Shown once the final page has been reached. */
  endNote?: string;
}

export function LibraryPage({
  feed,
  emptyTitle,
  emptyBody,
  emptyActionLabel,
  onEmptyAction,
  metaFor,
  endNote,
}: LibraryPageProps) {
  return (
    <Screen padded={false}>
      <VideoFeedList
        feed={feed}
        emptyTitle={emptyTitle}
        emptyBody={emptyBody}
        emptyAction={
          emptyActionLabel && onEmptyAction
            ? { label: emptyActionLabel, onPress: onEmptyAction }
            : undefined
        }
        metaFor={metaFor}
        endNote={endNote}
        onPressVideo={(entry) => navigatePush(r1tubeVideoPath(entry.video.id))}
      />
    </Screen>
  );
}
