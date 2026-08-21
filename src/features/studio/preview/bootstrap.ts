/**
 * R1 Studio — preview sandbox bootstrap.
 *
 * Injected by the preview service worker into every HTML response BEFORE
 * other scripts run. It bridges console output and runtime errors from the
 * sandboxed iframe to the Studio UI via postMessage.
 *
 * SECURITY MODEL:
 *   - The iframe is served with sandbox="allow-scripts allow-forms
 *     allow-modals allow-popups" and WITHOUT allow-same-origin → the project
 *     runs in an opaque origin that cannot touch R1 University's DOM,
 *     storage, cookies or fetch credentials.
 *   - The response carries its own strict CSP (no network, no external
 *     scripts) set by the preview route handler / service worker.
 *   - The parent validates every message by identity (event.source ===
 *     iframe.contentWindow), never by origin string (opaque origin reads as
 *     "null").
 *
 * This module exports the SOURCE of the bootstrap as a plain string so the
 * service worker can inject it verbatim; keep it dependency-free ES5-ish
 * code that runs in any browser context.
 */

export const PREVIEW_MESSAGE_MARKER = '__r1_studio_preview__';

export const PREVIEW_BOOTSTRAP_SOURCE = `
(function () {
  'use strict';
  var MARKER = '${PREVIEW_MESSAGE_MARKER}';
  var seq = 0;

  function send(payload) {
    try {
      payload[MARKER] = true;
      payload.seq = ++seq;
      payload.at = Date.now();
      window.parent.postMessage(payload, '*');
    } catch (_) { /* parent unreachable — never break the preview */ }
  }

  function format(args) {
    try {
      return Array.prototype.map.call(args, function (a) {
        if (typeof a === 'string') return a;
        try { return JSON.stringify(a); } catch (_) { return String(a); }
      }).join(' ');
    } catch (_) { return ''; }
  }

  ['log', 'info', 'warn', 'error', 'debug'].forEach(function (level) {
    var original = console[level] ? console[level].bind(console) : function () {};
    console[level] = function () {
      send({ kind: 'console', level: level, text: format(arguments) });
      original.apply(null, arguments);
    };
  });

  window.addEventListener('error', function (event) {
    send({
      kind: 'exception',
      level: 'exception',
      text: (event.message || 'Script error') +
        (event.filename ? '' : '') +
        ' (' + (event.lineno || 0) + ':' + (event.colno || 0) + ')'
    });
  });

  window.addEventListener('unhandledrejection', function (event) {
    var reason = event.reason;
    var text = 'Unhandled promise rejection';
    try {
      text += ': ' + (reason && reason.message ? reason.message : String(reason));
    } catch (_) { /* ignore */ }
    send({ kind: 'exception', level: 'exception', text: text });
  });

  // Sandboxed frames have an opaque origin where localStorage throws on
  // access. Shim it with an in-memory store so student projects using
  // localStorage still run inside the preview.
  ['localStorage', 'sessionStorage'].forEach(function (name) {
    try {
      window[name].getItem('__r1_probe__');
    } catch (_) {
      var memory = {};
      var shim = {
        getItem: function (k) { return Object.prototype.hasOwnProperty.call(memory, k) ? memory[k] : null; },
        setItem: function (k, v) { memory[k] = String(v); },
        removeItem: function (k) { delete memory[k]; },
        clear: function () { memory = {}; },
        key: function (i) { return Object.keys(memory)[i] ?? null; },
        get length() { return Object.keys(memory).length; }
      };
      try {
        Object.defineProperty(window, name, { value: shim, configurable: true });
      } catch (_) { /* leave as-is */ }
    }
  });

  send({ kind: 'ready', level: 'log', text: 'preview-ready' });
})();
`;
