/**
 * Native share for a video: the OS sheet, with the canonical web URL.
 *
 * `API_ORIGIN` is the deployment that serves `/r1tube/<id>`, so the recipient
 * gets a link that opens for them even without the app installed.
 */

import { Share } from 'react-native';

import { r1tubeVideoPath } from '@/lib/routing/routes';
import { API_ORIGIN } from '@/lib/supabase/env';

export function videoShareUrl(videoId: string): string {
  return `${API_ORIGIN}${r1tubeVideoPath(videoId)}`;
}

/** Resolves true when the sheet reported a share (or a copy on web). */
export async function shareVideo(title: string, videoId: string): Promise<boolean> {
  const url = videoShareUrl(videoId);
  try {
    const result = await Share.share({ title, message: `${title}\n${url}`, url });
    return result.action === Share.sharedAction;
  } catch {
    return false;
  }
}
