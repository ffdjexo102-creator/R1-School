/**
 * Web share for a video: the Web Share API when the browser offers it, and a
 * clipboard copy as the honest fallback. The URL is identical to native's.
 */

import { r1tubeVideoPath } from '@/lib/routing/routes';
import { API_ORIGIN } from '@/lib/supabase/env';

interface WebNavigator {
  share?: (data: { title: string; text: string; url: string }) => Promise<void>;
  clipboard?: { writeText?: (value: string) => Promise<void> };
}

export function videoShareUrl(videoId: string): string {
  return `${API_ORIGIN}${r1tubeVideoPath(videoId)}`;
}

export async function shareVideo(title: string, videoId: string): Promise<boolean> {
  const url = videoShareUrl(videoId);
  const nav = (globalThis as { navigator?: WebNavigator }).navigator;

  if (nav?.share) {
    try {
      await nav.share({ title, text: title, url });
      return true;
    } catch {
      // A dismissed sheet and an unavailable share target look the same here;
      // fall through to the clipboard rather than failing the action.
    }
  }

  if (nav?.clipboard?.writeText) {
    try {
      await nav.clipboard.writeText(url);
      return true;
    } catch {
      return false;
    }
  }

  return false;
}
