import { describe, expect, it } from 'vitest';
import { buildExternalEmbedUrl, checkExternalVideo, parseExternalVideoUrl } from './external-video';

const ID = 'dQw4w9WgXcQ';

describe('parseExternalVideoUrl', () => {
  it('accepts every supported YouTube URL shape', () => {
    expect(parseExternalVideoUrl(`https://www.youtube.com/watch?v=${ID}`)).toEqual({
      provider: 'youtube',
      id: ID,
    });
    expect(parseExternalVideoUrl(`https://youtu.be/${ID}`)).toEqual({
      provider: 'youtube',
      id: ID,
    });
    expect(parseExternalVideoUrl(`https://m.youtube.com/watch?v=${ID}&t=42s`)).toEqual({
      provider: 'youtube',
      id: ID,
    });
    expect(parseExternalVideoUrl(`https://www.youtube.com/shorts/${ID}`)).toEqual({
      provider: 'youtube',
      id: ID,
    });
    expect(parseExternalVideoUrl(`https://www.youtube.com/embed/${ID}`)).toEqual({
      provider: 'youtube',
      id: ID,
    });
    expect(parseExternalVideoUrl(`https://www.youtube.com/live/${ID}`)).toEqual({
      provider: 'youtube',
      id: ID,
    });
    expect(parseExternalVideoUrl(`https://youtube-nocookie.com/embed/${ID}`)).toEqual({
      provider: 'youtube',
      id: ID,
    });
  });

  it('rejects non-https and non-youtube hosts (SSRF guard)', () => {
    expect(parseExternalVideoUrl(`http://www.youtube.com/watch?v=${ID}`)).toBeNull();
    expect(parseExternalVideoUrl(`https://evil.com/watch?v=${ID}`)).toBeNull();
    expect(parseExternalVideoUrl(`https://youtube.com.evil.net/watch?v=${ID}`)).toBeNull();
    expect(parseExternalVideoUrl(`https://127.0.0.1/watch?v=${ID}`)).toBeNull();
    expect(parseExternalVideoUrl(`https://169.254.169.254/watch?v=${ID}`)).toBeNull();
    expect(parseExternalVideoUrl(`https://internal.corp/watch?v=${ID}`)).toBeNull();
    expect(parseExternalVideoUrl(`https://user:pass@youtube.com/watch?v=${ID}`)).toBeNull();
    expect(parseExternalVideoUrl('javascript:alert(1)')).toBeNull();
    expect(parseExternalVideoUrl(`file:///etc/passwd`)).toBeNull();
  });

  it('rejects malformed or missing video ids', () => {
    expect(parseExternalVideoUrl('https://www.youtube.com/watch')).toBeNull();
    expect(parseExternalVideoUrl('https://www.youtube.com/watch?v=short')).toBeNull();
    expect(parseExternalVideoUrl('https://www.youtube.com/watch?v=tooLongVideoId')).toBeNull();
    expect(parseExternalVideoUrl('https://youtu.be/')).toBeNull();
    expect(parseExternalVideoUrl('https://www.youtube.com/')).toBeNull();
    expect(parseExternalVideoUrl('https://www.youtube.com/watch?v=bad*chars!x')).toBeNull();
  });

  it('rejects non-string and oversized input', () => {
    expect(parseExternalVideoUrl(null)).toBeNull();
    expect(parseExternalVideoUrl(123)).toBeNull();
    expect(parseExternalVideoUrl(`https://www.youtube.com/watch?v=${ID}&q=${'a'.repeat(600)}`)).toBeNull();
  });

  it('trims surrounding whitespace', () => {
    expect(parseExternalVideoUrl(`  https://youtu.be/${ID}  `)).toEqual({
      provider: 'youtube',
      id: ID,
    });
  });
});

describe('buildExternalEmbedUrl', () => {
  it('builds the privacy-enhanced host from a validated id', () => {
    expect(buildExternalEmbedUrl({ provider: 'youtube', id: ID })).toBe(
      `https://www.youtube-nocookie.com/embed/${ID}`
    );
  });
});

describe('checkExternalVideo', () => {
  const okResponse = (url: string, body: unknown, status = 200) => ({
    url,
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  });

  it('reports available videos with title and thumbnail', async () => {
    const fetchImpl = async () =>
      okResponse('https://www.youtube.com/oembed', {
        title: 'A lecture',
        thumbnail_url: 'https://i.ytimg.com/vi/x/hqdefault.jpg',
      }) as unknown as Response;

    const result = await checkExternalVideo(
      { provider: 'youtube', id: ID },
      fetchImpl as unknown as typeof fetch
    );
    expect(result.available).toBe(true);
    expect(result.title).toBe('A lecture');
    expect(result.thumbnailUrl).toBe('https://i.ytimg.com/vi/x/hqdefault.jpg');
  });

  it('treats 404/400 as unavailable', async () => {
    for (const status of [400, 404, 401, 403]) {
      const fetchImpl = async () => okResponse('https://www.youtube.com/oembed', {}, status);
      const result = await checkExternalVideo(
        { provider: 'youtube', id: ID },
        fetchImpl as unknown as typeof fetch
      );
      expect(result.available).toBe(false);
      expect(result.reason).toBe('unavailable');
    }
  });

  it('refuses a redirect that escapes the allowlist', async () => {
    const fetchImpl = async () => okResponse('https://evil.example.com/steal', { title: 'x' });
    const result = await checkExternalVideo(
      { provider: 'youtube', id: ID },
      fetchImpl as unknown as typeof fetch
    );
    expect(result.available).toBe(false);
    expect(result.reason).toBe('unavailable');
  });

  it('maps network failures to network_error', async () => {
    const fetchImpl = async () => {
      throw new Error('timeout');
    };
    const result = await checkExternalVideo(
      { provider: 'youtube', id: ID },
      fetchImpl as unknown as typeof fetch
    );
    expect(result.available).toBe(false);
    expect(result.reason).toBe('network_error');
  });

  it('strips non-https thumbnails', async () => {
    const fetchImpl = async () =>
      okResponse('https://www.youtube.com/oembed', {
        title: 't',
        thumbnail_url: 'http://insecure.example.com/x.jpg',
      });
    const result = await checkExternalVideo(
      { provider: 'youtube', id: ID },
      fetchImpl as unknown as typeof fetch
    );
    expect(result.available).toBe(true);
    expect(result.thumbnailUrl).toBeNull();
  });
});
