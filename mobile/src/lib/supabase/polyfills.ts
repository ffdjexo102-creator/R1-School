/**
 * Runtime polyfills required before Supabase is imported.
 *
 * 1. `react-native-url-polyfill` — `@supabase/supabase-js` builds its REST and
 *    auth requests with the `URL`/`URLSearchParams` API, which Hermes does not
 *    provide natively.
 * 2. `globalThis.crypto.getRandomValues` — auth-js uses it to generate PKCE
 *    verifiers and state values. Hermes has no WebCrypto; `expo-crypto` does.
 *    We install it only when it is missing, so a future RN release that ships
 *    WebCrypto wins automatically.
 *
 * This module must be imported (for its side effects) before `@supabase/*`.
 */

import 'react-native-url-polyfill/auto';
import * as Crypto from 'expo-crypto';

type CryptoLike = { getRandomValues?: (array: Uint8Array) => Uint8Array };

function installRandomValues(): void {
  const target = globalThis as unknown as { crypto?: CryptoLike };
  if (!target.crypto) {
    target.crypto = {};
  }
  if (typeof target.crypto.getRandomValues === 'function') return;
  target.crypto.getRandomValues = (array: Uint8Array): Uint8Array => {
    // expo-crypto fills the array synchronously on native and web.
    const filled = Crypto.getRandomValues(array);
    // Some platforms return a new array; copy into the caller's buffer so
    // callers relying on in-place mutation (as WebCrypto does) still work.
    if (filled && filled !== array) array.set(filled);
    return array;
  };
}

installRandomValues();

export {};