/**
 * Static asset module declarations.
 *
 * Metro resolves an imported image to an opaque asset id (a number) at bundle
 * time. TypeScript has no built-in knowledge of that, so the shape is declared
 * here. `expo-env.d.ts` (the file Expo CLI normally generates) is not committed,
 * so this is the explicit replacement for the image types the app imports.
 */

declare module '*.png' {
  const asset: number;
  export default asset;
}

declare module '*.jpg' {
  const asset: number;
  export default asset;
}

declare module '*.svg' {
  const asset: number;
  export default asset;
}