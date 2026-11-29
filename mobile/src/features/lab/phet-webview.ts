/**
 * Android WebView touch-hardening, URL allowlisting, and Joist runtime bridge
 * helpers for PhET Studio simulations.
 */

export type PhetBridgeMessage =
  | { type: 'phet-ready'; playing: boolean }
  | { type: 'phet-playing'; playing: boolean }
  | { type: 'phet-timeout' };

export type PhetCommand = 'play' | 'pause' | 'toggle' | 'reset';

export const PHET_LOAD_TIMEOUT_MS = 18000;

/**
 * Injected right after document load inside Android/iOS WebView:
 * 1. Locks viewport pinch-zoom and document scrolling so multi-touch/drag gestures
 *    inside PhET sliders and interactive objects never fight the container.
 * 2. Connects to `window.phet.joist.sim` so the native toolbar can control
 *    Play/Pause and real model/view Reset without modifying PhET bundles.
 */
export const PHET_TOUCH_AND_BRIDGE_INJECTED_JS = `
(function() {
  try {
    var head = document.head || document.documentElement;
    if (head && !document.getElementById('r1-phet-viewport-meta')) {
      var existingMeta = document.querySelector('meta[name="viewport"]');
      if (!existingMeta) {
        existingMeta = document.createElement('meta');
        existingMeta.id = 'r1-phet-viewport-meta';
        existingMeta.setAttribute('name', 'viewport');
        head.appendChild(existingMeta);
      }
      existingMeta.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover');
    }
    if (head && !document.getElementById('r1-phet-touch-style')) {
      var style = document.createElement('style');
      style.id = 'r1-phet-touch-style';
      style.textContent = 'html, body { margin: 0 !important; padding: 0 !important; width: 100% !important; height: 100% !important; overflow: hidden !important; touch-action: none !important; overscroll-behavior: none !important; -webkit-user-select: none !important; user-select: none !important; -webkit-touch-callout: none !important; }';
      head.appendChild(style);
    }

    var post = function(payload) {
      try {
        if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
          window.ReactNativeWebView.postMessage(JSON.stringify(payload));
        }
      } catch (e) {}
    };

    var setActive = function(sim, nextVal) {
      try {
        var prop = sim && sim.activeProperty;
        if (!prop) return;
        if (typeof prop.set === 'function') prop.set(nextVal);
        else prop.value = nextVal;
      } catch (e) {}
    };

    var resetScreen = function(screen) {
      if (!screen) return false;
      var ran = false;
      var model = screen.model || screen._model;
      if (model && typeof model.reset === 'function') {
        try { model.reset(); ran = true; } catch (e) {}
      }
      var view = screen.view || screen._view;
      if (view && typeof view.reset === 'function') {
        try { view.reset(); ran = true; } catch (e) {}
      }
      if (typeof screen.reset === 'function') {
        try { screen.reset(); } catch (e) {}
      }
      return ran;
    };

    var attachBridge = function() {
      var sim = window.phet && window.phet.joist && window.phet.joist.sim;
      if (!sim || !sim.activeProperty) return false;
      if (sim.allScreensCreated === false) return false;
      if (typeof sim.frameCounter === 'number' && sim.frameCounter < 1) return false;
      if (Array.isArray(sim.screens)) {
        for (var si = 0; si < sim.screens.length; si++) {
          var sc = sim.screens[si];
          if (sc && typeof sc.createView === 'function' && !sc._view && !sc.view) return false;
        }
      }

      if (!window.__r1PhetBridgeAttached) {
        window.__r1PhetBridgeAttached = true;
        window.__r1PhetBridge = {
          play: function() {
            var s = window.phet && window.phet.joist && window.phet.joist.sim;
            setActive(s, true);
          },
          pause: function() {
            var s = window.phet && window.phet.joist && window.phet.joist.sim;
            setActive(s, false);
          },
          toggle: function() {
            var s = window.phet && window.phet.joist && window.phet.joist.sim;
            if (!s || !s.activeProperty) return;
            setActive(s, !Boolean(s.activeProperty.value));
          },
          reset: function() {
            var s = window.phet && window.phet.joist && window.phet.joist.sim;
            if (!s) return;
            var sel = s.selectedScreenProperty && s.selectedScreenProperty.value;
            var ran = false;
            if (sel && sel !== s.homeScreen) {
              ran = resetScreen(sel);
            } else {
              var list = s.simScreens || s.screens || [];
              for (var i = 0; i < list.length; i++) {
                if (list[i] && list[i] !== s.homeScreen) {
                  if (resetScreen(list[i])) ran = true;
                }
              }
            }
            if (!ran) {
              var btn = document.querySelector('button[aria-label="Reset All"]');
              if (btn && typeof btn.click === 'function') btn.click();
            }
            setActive(s, true);
          }
        };

        if (typeof sim.activeProperty.link === 'function') {
          sim.activeProperty.link(function(val) {
            post({ type: 'phet-playing', playing: Boolean(val) });
          });
        }
        post({ type: 'phet-ready', playing: Boolean(sim.activeProperty.value) });
      }
      return true;
    };

    if (!attachBridge()) {
      var tries = 0;
      var maxTries = 60;
      var pollTimer = setInterval(function() {
        tries += 1;
        if (attachBridge()) {
          clearInterval(pollTimer);
          return;
        }
        if (tries >= maxTries) {
          clearInterval(pollTimer);
          post({ type: 'phet-timeout' });
        }
      }, 250);
    }
  } catch (e) {}
  true;
})();
`;

export function buildPhetCommandJs(command: PhetCommand): string {
  return `(function(){try{if(window.__r1PhetBridge&&typeof window.__r1PhetBridge['${command}']==='function'){window.__r1PhetBridge['${command}']();}}catch(e){}return true;})();`;
}

export function parsePhetBridgeMessage(raw: string): PhetBridgeMessage | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as Record<string, unknown>;
    if (obj.type === 'phet-ready' && typeof obj.playing === 'boolean') {
      return { type: 'phet-ready', playing: obj.playing };
    }
    if (obj.type === 'phet-playing' && typeof obj.playing === 'boolean') {
      return { type: 'phet-playing', playing: obj.playing };
    }
    if (obj.type === 'phet-timeout') {
      return { type: 'phet-timeout' };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Keeps the WebView locked onto the active PhET runtime bundle (or its own
 * subresources / data / blob URLs). External info links inside PhET's menu
 * are intercepted so tapping them does not strand the user outside the sim.
 */
export function isAllowedSimulationRequest(requestUrl: string, activeUrl: string): boolean {
  if (!requestUrl) return false;
  const lower = requestUrl.toLowerCase();
  if (lower === 'about:blank' || lower.startsWith('data:') || lower.startsWith('blob:')) {
    return true;
  }

  try {
    const req = new URL(requestUrl);
    const active = new URL(activeUrl);
    if (req.origin !== active.origin) {
      return false;
    }
    // Exact active simulation or same simulation asset directory
    if (req.pathname === active.pathname) return true;
    const lastSlash = active.pathname.lastIndexOf('/');
    const baseDir = lastSlash >= 0 ? active.pathname.slice(0, lastSlash + 1) : '/';
    return req.pathname.startsWith(baseDir);
  } catch {
    return false;
  }
}
