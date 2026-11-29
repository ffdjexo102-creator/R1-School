import { describe, expect, it } from '@jest/globals';

import {
  buildPhetCommandJs,
  isAllowedSimulationRequest,
  parsePhetBridgeMessage,
} from '../phet-webview';

describe('phet-webview helpers', () => {
  it('parses valid bridge messages and ignores malformed ones', () => {
    expect(parsePhetBridgeMessage(JSON.stringify({ type: 'phet-ready', playing: true }))).toEqual({
      type: 'phet-ready',
      playing: true,
    });
    expect(parsePhetBridgeMessage(JSON.stringify({ type: 'phet-playing', playing: false }))).toEqual({
      type: 'phet-playing',
      playing: false,
    });
    expect(parsePhetBridgeMessage(JSON.stringify({ type: 'phet-timeout' }))).toEqual({
      type: 'phet-timeout',
    });
    expect(parsePhetBridgeMessage('not json')).toBeNull();
    expect(parsePhetBridgeMessage(JSON.stringify({ type: 'unknown' }))).toBeNull();
  });

  it('builds safe injected command wrappers', () => {
    expect(buildPhetCommandJs('toggle')).toContain("__r1PhetBridge['toggle']()");
    expect(buildPhetCommandJs('reset')).toContain("__r1PhetBridge['reset']()");
  });

  it('keeps WebView locked onto the active PhET simulation directory', () => {
    const activeUrl =
      'https://r1-univercity.vercel.app/phet/sims/projectile-motion/projectile-motion_en_phet.html';

    expect(isAllowedSimulationRequest(activeUrl, activeUrl)).toBe(true);
    expect(
      isAllowedSimulationRequest(
        'https://r1-univercity.vercel.app/phet/sims/projectile-motion/chunk.js',
        activeUrl,
      ),
    ).toBe(true);
    expect(isAllowedSimulationRequest('about:blank', activeUrl)).toBe(true);
    expect(isAllowedSimulationRequest('data:text/html,ok', activeUrl)).toBe(true);
    expect(isAllowedSimulationRequest('blob:https://r1-univercity.vercel.app/123', activeUrl)).toBe(
      true,
    );

    // Block external sites or unrelated app routes from hijacking the simulation WebView
    expect(isAllowedSimulationRequest('https://phet.colorado.edu/en/about', activeUrl)).toBe(false);
    expect(isAllowedSimulationRequest('https://r1-univercity.vercel.app/community', activeUrl)).toBe(
      false,
    );
  });
});
