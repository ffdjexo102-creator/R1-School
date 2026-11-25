/**
 * Screen — the page shell.
 *
 * One job: give every screen the same background, safe-area handling, page
 * padding, tablet max-width, optional scrolling and optional pull-to-refresh, so
 * no screen has to re-derive insets or invent its own padding. It deliberately
 * does NOT nest scroll views inside each other: a caller picks `scroll` or uses
 * a FlatList as the single scroller, never both (see the contract doc).
 */

import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { useTheme } from '@/design/theme';
import { layout } from '@/design/tokens';

export interface ScreenProps {
  children: React.ReactNode;
  /** Wrap the content in a ScrollView. Do not combine with a FlatList child. */
  scroll?: boolean;
  /** Horizontal page padding. Default `true`. */
  padded?: boolean;
  /** Safe-area edges to respect. Defaults to top and bottom. */
  edges?: readonly Edge[];
  /** Background layer: the ivory page (default) or a raised surface. */
  background?: 'background' | 'surface';
  /** Wrap in a KeyboardAvoidingView — used by forms. */
  keyboard?: boolean;
  /** Optional vertical offset passed to KeyboardAvoidingView. */
  keyboardVerticalOffset?: number;
  /** Pull-to-refresh state and handler; both must be supplied to take effect. */
  refreshing?: boolean;
  onRefresh?: () => void;
  contentContainerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  /** Vertically centre the content (auth and empty states). */
  center?: boolean;
  testID?: string;
}

export function Screen({
  children,
  scroll = false,
  padded = true,
  edges = ['top', 'bottom'],
  background = 'background',
  keyboard = false,
  keyboardVerticalOffset = Platform.OS === 'android' ? 80 : 0,
  refreshing,
  onRefresh,
  contentContainerStyle,
  style,
  center = false,
  testID,
}: ScreenProps) {
  const theme = useTheme().theme;
  const backgroundColor = background === 'surface' ? theme.surface : theme.background;

  const inner: StyleProp<ViewStyle> = [
    styles.content,
    padded && { paddingHorizontal: layout.screenPadding },
    center && styles.centered,
    contentContainerStyle,
  ];

  const body = scroll ? (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={inner}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={Boolean(refreshing)}
            onRefresh={onRefresh}
            tintColor={theme.textMuted}
            colors={[theme.accent]}
          />
        ) : undefined
      }>
      {children}
    </ScrollView>
  ) : (
    <View style={inner}>{children}</View>
  );

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor }, style]} edges={edges} testID={testID}>
      <View style={styles.centerColumn}>
        {keyboard ? (
          <KeyboardAvoidingView
            style={styles.flex}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            keyboardVerticalOffset={keyboardVerticalOffset}>
            {body}
          </KeyboardAvoidingView>
        ) : (
          body
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // Keeps line lengths readable on tablets without changing phone layout.
  centerColumn: { flex: 1, width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center' },
  content: { flexGrow: 1, paddingVertical: 16 },
  centered: { justifyContent: 'center' },
});