/**
 * Typed navigation helpers.
 *
 * Expo Router's `typedRoutes` experiment types `href` as a union of known
 * routes, which rejects a runtime `string` (a `next` param, a registry href).
 * These two helpers are the single, deliberate place that cast happens, so the
 * rest of the app can navigate by string without scattering `as never` around.
 */

import { router } from 'expo-router';

type NavigationTarget = Parameters<typeof router.replace>[0];

export function navigateReplace(path: string): void {
  router.replace(path as NavigationTarget);
}

export function navigatePush(path: string): void {
  router.push(path as NavigationTarget);
}