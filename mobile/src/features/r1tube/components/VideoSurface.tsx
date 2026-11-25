/**
 * VideoSurface (native) — the one place R1Tube media is drawn.
 *
 * Two transports, each chosen by the SERVER's playback payload:
 *  - `external` → a WebView running the provider's own embedded player. The
 *    page is a local, generated wrapper (no remote host is trusted to inject
 *    script); progress comes from the provider's iframe API, never from wall
 *    clock time.
 *  - `hosted` → `expo-video`. Progress is accumulated from the player's real
 *    clock, and seek jumps are discarded so watching 10 seconds and dragging to
 *    the end cannot be reported as ten minutes.
 *
 * A locked or unavailable video is never given a URL by the playback route, so
 * `playback` stays null and this component only shows the poster.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { Icon } from '@/design/components';
import { useTheme } from '@/design/theme';
import { radius } from '@/design/tokens';

import type { VideoSurfaceProps } from './VideoSurface.types';

/** Extract the provider id from a server-built embed URL. Never invents one. */
function providerVideoId(embedUrl: string): string | null {
  const match = /\/embed\/([A-Za-z0-9_-]{11})(?:[?/]|$)/.exec(embedUrl);
  return match?.[1] ?? null;
}

/**
 * Minimal player page. The plain iframe is the baseline (it works even if the
 * iframe API cannot load); `YT.Player` replaces it when available so progress
 * can be read from the provider's clock.
 */
function buildPlayerHtml(embedUrl: string, videoId: string | null): string {
  const escapedUrl = embedUrl.replace(/"/g, '&quot;');
  const tracker = videoId
    ? `
    var player = null, played = 0, last = 0, ready = false;
    function onYouTubeIframeAPIReady() {
      player = new YT.Player('player', {
        videoId: '${videoId}',
        playerVars: { playsinline: 1, rel: 0, modestbranding: 1 },
        events: {
          onReady: function () { ready = true; last = player.getCurrentTime() || 0; }
        }
      });
    }
    setInterval(function () {
      if (!ready || !player || !player.getCurrentTime) return;
      var state = player.getPlayerState();
      var now = player.getCurrentTime();
      var delta = now - last;
      // Only count forward progress while actually playing; ignore seeks.
      if (state === 1 && delta > 0 && delta < 2.5) played += delta;
      last = now;
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ played: Math.round(played), state: state }));
      }
    }, 4000);
    `
    : '';

  return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
<style>
  html, body { margin: 0; padding: 0; height: 100%; background: #000; overflow: hidden; }
  #player, iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
</style>
</head>
<body>
<div id="player">
  <iframe
    src="${escapedUrl}"
    title="Video"
    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
    allowfullscreen
    referrerpolicy="strict-origin-when-cross-origin"></iframe>
</div>
${videoId ? '<script src="https://www.youtube.com/iframe_api"></script>' : ''}
<script>${tracker}</script>
</body>
</html>`;
}

function HostedPlayer({ uri, posterUrl, onProgress }: {
  uri: string;
  posterUrl?: string | null;
  onProgress?: (watchedSeconds: number) => void;
}) {
  const [firstFrame, setFirstFrame] = useState(false);
  const player = useVideoPlayer(uri, (instance) => {
    // One tick per second is the finest granularity we need for reporting.
    instance.timeUpdateEventInterval = 1;
  });

  const { currentTime } = useEvent(player, 'timeUpdate', {
    currentTime: 0,
    currentLiveTimestamp: null,
    currentOffsetFromLive: null,
    bufferedPosition: 0,
  });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });

  const lastPosition = useRef(0);
  const watched = useRef(0);

  useEffect(() => {
    const now = Number.isFinite(currentTime) ? currentTime : 0;
    const delta = now - lastPosition.current;
    // A delta above the event interval means a seek, not watching.
    if (isPlaying && delta > 0 && delta < 2.5) {
      watched.current += delta;
      onProgress?.(Math.round(watched.current));
    }
    lastPosition.current = now;
  }, [currentTime, isPlaying, onProgress]);

  return (
    <View style={styles.fill}>
      <VideoView
        player={player}
        style={styles.fill}
        nativeControls
        contentFit="contain"
        onFirstFrameRender={() => setFirstFrame(true)}
      />
      {!firstFrame && posterUrl ? (
        <Image source={{ uri: posterUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
      ) : null}
    </View>
  );
}

export function VideoSurface({ playback, posterUrl, title, onProgress, blocked = false }: VideoSurfaceProps) {
  const theme = useTheme().theme;

  const embedId = playback?.kind === 'external' ? providerVideoId(playback.embedUrl) : null;
  const html = useMemo(
    () => (playback?.kind === 'external' ? buildPlayerHtml(playback.embedUrl, embedId) : ''),
    [playback, embedId],
  );

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      try {
        const payload = JSON.parse(event.nativeEvent.data) as { played?: number };
        if (typeof payload.played === 'number' && payload.played >= 0) {
          onProgress?.(payload.played);
        }
      } catch {
        // A malformed message is ignored; playback itself is unaffected.
      }
    },
    [onProgress],
  );

  const showPoster = (
    <View style={[styles.fill, styles.poster]}>
      {posterUrl ? (
        <Image source={{ uri: posterUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
      ) : null}
      <View style={styles.center}>
        {blocked ? (
          <Icon name="lock-closed" size={30} color="#FFFFFF" />
        ) : playback ? null : (
          <ActivityIndicator color="#FFFFFF" />
        )}
      </View>
    </View>
  );

  return (
    <View
      style={[styles.frame, { backgroundColor: '#000', borderColor: theme.border }]}
      accessibilityLabel={title}>
      {playback?.kind === 'external' ? (
        <WebView
          source={{ html, baseUrl: 'https://www.youtube-nocookie.com' }}
          style={styles.fill}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          allowsInlineMediaPlayback
          allowsFullscreenVideo
          mediaPlaybackRequiresUserAction={false}
          onMessage={handleMessage}
          setSupportMultipleWindows={false}
        />
      ) : playback?.kind === 'hosted' ? (
        <HostedPlayer uri={playback.playbackUrl} posterUrl={posterUrl} onProgress={onProgress} />
      ) : (
        showPoster
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: radius.md,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
  fill: { flex: 1, width: '100%', height: '100%' },
  poster: { justifyContent: 'center', alignItems: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
});
