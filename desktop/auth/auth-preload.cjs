'use strict';

/**
 * Secure preload for the desktop authentication screen.
 *
 * A shell-owned surface (like the title strip): it never navigates, opens
 * windows, or fetches anything itself — every action is a validated IPC call
 * into the main process, which owns the OAuth flow, the token exchange and
 * the cookie jar. The bridge deliberately exposes nothing else.
 */

const { contextBridge, ipcRenderer } = require('electron');

const call = (channel, payload) => ipcRenderer.invoke(channel, payload);

contextBridge.exposeInMainWorld('r1Auth', {
  isAuthScreen: true,

  /** Begin Google sign-in: main opens the system browser. */
  beginGoogle() {
    return call('r1-auth:begin-google');
  },

  /** Email + password sign-in. */
  signInPassword(email, password) {
    return call('r1-auth:password-sign-in', { email, password });
  },

  /** Create an account (email + password). */
  signUp(email, password) {
    return call('r1-auth:signup', { email, password });
  },

  /** Send an SMS code. */
  sendOtp(phone) {
    return call('r1-auth:otp-send', { phone });
  },

  /** Verify an SMS code. */
  verifyOtp(phone, token) {
    return call('r1-auth:otp-verify', { phone, token });
  },

  /** Open the web app's password-reset page in the system browser. */
  forgotPassword() {
    return call('r1-auth:forgot-password');
  },

  /** Cancel a pending Google sign-in. */
  cancel() {
    return call('r1-auth:cancel');
  },

  /** Shell version + deployed web origin (footer display only). */
  getInfo() {
    return call('r1-auth:get-info');
  },

  /**
   * State events from the main process. Phases:
   *   idle | google-waiting | otp-sent | success | expired
   *   { phase:'error', message }
   * @param {(state: object) => void} callback
   * @returns {() => void} unsubscribe
   */
  onState(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, state) => {
      try { callback(state); } catch { /* never break the screen */ }
    };
    ipcRenderer.on('r1-auth:state', listener);
    return () => ipcRenderer.removeListener('r1-auth:state', listener);
  },

  /**
   * Theme relay events from the main process (the app's own light/dark
   * choice). Callback receives `dark: boolean`.
   * @param {(dark: boolean) => void} callback
   * @returns {() => void} unsubscribe
   */
  onTheme(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, state) => {
      try { callback(!!state?.dark); } catch { /* never break the screen */ }
    };
    ipcRenderer.on('r1-auth:theme', listener);
    return () => ipcRenderer.removeListener('r1-auth:theme', listener);
  },
});
