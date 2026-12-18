/**
 * Icon — themed wrapper around the bundled Ionicons set.
 *
 * The app uses one icon family so glyph metrics stay consistent. Route and
 * feature definitions name icons as plain strings; this component resolves the
 * colour from the theme unless one is passed explicitly, so an icon is never
 * accidentally invisible in dark mode.
 */

import React from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useTheme } from '@/design/theme';

export type IconName = keyof typeof Ionicons.glyphMap;

export interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
  /** Ionicons ships an outlined set used by default; `filled` opts into solid. */
  filled?: boolean;
}

export function Icon({ name, size = 22, color, filled = false }: IconProps) {
  const { theme } = useTheme();
  const resolvedColor = color ?? theme.text;
  return <Ionicons name={name} size={size} color={resolvedColor} />;
}

export { Ionicons };