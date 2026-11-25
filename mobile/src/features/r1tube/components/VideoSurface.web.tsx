/**
 * VideoSurface (web) — the browser build's player.
 *
 * A WebView does not render on react-native-web, and expo-video's `<video>`
 * element cannot play a YouTube embed URL, so the web build uses the platform
 * primitives directly: an iframe for external videos (the same embed URL the
 * desktop product loads) and a native `<video>` element for hosted ones.
 *
 * The native file remains the source of truth for the contract; this one only
 * swaps the rendering primitives.
 */

import React, { useCallback, useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/design/theme';
import { radius } from '@/design/tokens';

import type { VideoSurfaceProps } from './VideoSurface.types';

export function VideoSurface({ playback, posterUrl, title, onProgress, blocked = false }: VideoSurfaceProps) {
  const theme = useTheme().theme;
  const lastPosition = useRef(0);
  const watched = useRef(0);

  const handleTimeUpdate = useCallback(
    (event: React.SyntheticEvent<HTMLVideoElement>) => {
      const media = event.currentTarget;
      const now = media.currentTime;
      const delta = now - lastPosition.current;
      if (!media.seeking && !media.paused && delta > 0 && delta < 2.5) {
        watched.current += delta;
        onProgress?.(Math.round(watched.current));
      }
      lastPosition.current = now;
    },
    [onProgress],
  );

  const frame = {
    position: 'relative' as const,
    width: '100%',
    aspectRatio: '16 / 9',
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: '#000000',
    border: `1px solid ${theme.border}`,
  };

  if (playback?.kind === 'external') {
    return (
      <View style={frame as never} accessibilityLabel={title}>
        <iframe
          src={playback.embedUrl}
          title={title}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </View>
    );
  }

  if (playback?.kind === 'hosted') {
    return (
      <View style={frame as never} accessibilityLabel={title}>
        <video
          src={playback.playbackUrl}
          controls
          playsInline
          poster={posterUrl ?? undefined}
          onTimeUpdate={handleTimeUpdate}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }}>
          <track kind="captions" />
        </video>
      </View>
    );
  }

  return (
    <View
      style={[frame as never, styles.poster]}
      accessibilityLabel={title}
      accessibilityRole="image">
      {posterUrl ? (
        <img
          src={posterUrl}
          alt=""
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
        />
      ) : null}
      {blocked ? null : <span style={styles.spinner} aria-hidden="true" />}
    </View>
  );
}

const styles = StyleSheet.create({
  poster: { justifyContent: 'center', alignItems: 'center' },
  spinner: {
    width: 24,
    height: 24,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.35)',
    borderTopColor: '#FFFFFF',
  },
});
