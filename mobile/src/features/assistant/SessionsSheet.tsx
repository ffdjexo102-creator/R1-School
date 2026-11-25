/**
 * AI Tutor Sessions bottom sheet — lists, date-groups, searches, creates,
 * renames and deletes shared `ai_conversations` sessions (synced under RLS with R1 Web).
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  SectionList,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppText,
  Badge,
  Button,
  Card,
  Icon,
  Spinner,
  StateView,
} from '@/design/components';
import { useTheme } from '@/design/theme';
import { elevation, hitTarget, radius, spacing } from '@/design/tokens';
import type { MessageKey } from '@/lib/i18n/messages';
import { useI18n } from '@/lib/i18n/provider';
import type { TutorConversation } from '@/lib/supabase/ai-tutor';

import { useKeyboardOverlap } from './useKeyboardOverlap';

export type AssistantPersona = 'tutor' | 'math_physics' | 'coding' | 'socratic' | 'translator';

export const PERSONA_LABEL_KEYS: Record<AssistantPersona, MessageKey> = {
  tutor: 'assistant.persona.tutor',
  math_physics: 'assistant.persona.math',
  coding: 'assistant.persona.coding',
  socratic: 'assistant.persona.socratic',
  translator: 'assistant.persona.translator',
};

export function normalizePersona(value: string | null | undefined): AssistantPersona {
  if (
    value === 'math_physics' ||
    value === 'coding' ||
    value === 'socratic' ||
    value === 'translator'
  ) {
    return value;
  }
  return 'tutor';
}

export type SessionBucketKey = 'assistant.today' | 'assistant.previous7Days' | 'assistant.earlier';

export interface SessionSection {
  titleKey: SessionBucketKey;
  data: TutorConversation[];
}

export function groupConversationsByDate(
  conversations: TutorConversation[],
  nowMs: number = Date.now(),
): SessionSection[] {
  const startOfToday = new Date(nowMs);
  startOfToday.setHours(0, 0, 0, 0);
  const todayCutoff = startOfToday.getTime();
  const weekCutoff = todayCutoff - 6 * 86_400_000;

  const today: TutorConversation[] = [];
  const week: TutorConversation[] = [];
  const earlier: TutorConversation[] = [];

  for (const conv of conversations) {
    const raw = conv.updated_at || conv.created_at;
    const ms = raw ? new Date(raw).getTime() : NaN;
    if (!Number.isFinite(ms) || ms >= todayCutoff) {
      today.push(conv);
    } else if (ms >= weekCutoff) {
      week.push(conv);
    } else {
      earlier.push(conv);
    }
  }

  const sections: SessionSection[] = [];
  if (today.length > 0) sections.push({ titleKey: 'assistant.today', data: today });
  if (week.length > 0) sections.push({ titleKey: 'assistant.previous7Days', data: week });
  if (earlier.length > 0) sections.push({ titleKey: 'assistant.earlier', data: earlier });
  return sections;
}

export interface SessionsSheetProps {
  visible: boolean;
  conversations: TutorConversation[];
  activeId: string | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onRetry: () => void;
  onNewChat: () => void;
  onSelect: (conv: TutorConversation) => void;
  onRename: (id: string, title: string) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
}

export function SessionsSheet({
  visible,
  conversations,
  activeId,
  loading,
  error,
  onClose,
  onRetry,
  onNewChat,
  onSelect,
  onRename,
  onDelete,
}: SessionsSheetProps) {
  const theme = useTheme().theme;
  const { t, direction, relativeTime } = useI18n();
  const insets = useSafeAreaInsets();
  const { containerRef, keyboardOverlap, keyboardVisible, onContainerLayout } =
    useKeyboardOverlap(visible);

  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');

  useEffect(() => {
    if (!visible) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setEditingId(null);
      setQuery('');
    }
  }, [visible]);

  const sections = useMemo(() => {
    const clean = query.trim().toLowerCase();
    const list = clean
      ? conversations.filter((conv) => conv.title.toLowerCase().includes(clean))
      : conversations;
    return groupConversationsByDate(list);
  }, [conversations, query]);

  const commitRename = () => {
    if (!editingId) return;
    const clean = editTitle.trim();
    const targetId = editingId;
    setEditingId(null);
    if (clean) {
      void onRename(targetId, clean);
    }
  };

  const confirmDelete = (conv: TutorConversation) => {
    Alert.alert(t('assistant.deleteSession'), t('assistant.deleteSessionConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => {
          void onDelete(conv.id);
        },
      },
    ]);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}>
      <View
        ref={containerRef}
        onLayout={onContainerLayout}
        style={[styles.backdrop, { paddingBottom: keyboardOverlap }]}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: theme.scrim }]}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
        />
        <View
          style={[
            styles.sheet,
            elevation.overlay,
            {
              backgroundColor: theme.background,
              borderColor: theme.border,
              paddingBottom: keyboardVisible ? spacing.sm : Math.max(insets.bottom, spacing.lg),
            },
          ]}>
          <View style={styles.handleWrap}>
            <View style={[styles.handle, { backgroundColor: theme.borderStrong }]} />
          </View>

          <View style={[styles.sheetHeader, { flexDirection: direction.row }]}>
            <View style={styles.flex}>
              <AppText variant="heading">{t('assistant.sessions')}</AppText>
            </View>
            <Button
              label={t('assistant.newConversation')}
              icon="create-outline"
              variant="secondary"
              fullWidth={false}
              onPress={() => {
                onNewChat();
                onClose();
              }}
              style={styles.newBtn}
            />
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t('common.close')}
              hitSlop={8}
              style={({ pressed }) => [
                styles.iconBtn,
                {
                  backgroundColor: theme.surfaceSunken,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}>
              <Icon name="close-outline" size={20} color={theme.text} />
            </Pressable>
          </View>

          <View
            style={[
              styles.searchRow,
              {
                flexDirection: direction.row,
                backgroundColor: theme.surfaceSunken,
                borderColor: theme.border,
              },
            ]}>
            <Icon name="search-outline" size={18} color={theme.textFaint} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t('assistant.sessionsSearch')}
              placeholderTextColor={theme.textFaint}
              returnKeyType="search"
              style={[
                styles.searchInput,
                { color: theme.text, textAlign: direction.textAlign },
              ]}
            />
            {query.length > 0 ? (
              <Pressable
                onPress={() => setQuery('')}
                accessibilityRole="button"
                accessibilityLabel={t('common.close')}
                hitSlop={8}
                style={styles.clearBtn}>
                <Icon name="close-outline" size={18} color={theme.textMuted} />
              </Pressable>
            ) : null}
          </View>

          {loading && conversations.length === 0 ? (
            <Spinner label={t('common.loading')} />
          ) : error && conversations.length === 0 ? (
            <View style={styles.statePad}>
              <StateView
                kind="error"
                title={t('assistant.loadSessionsError')}
                body={error}
                onRetry={onRetry}
              />
            </View>
          ) : (
            <SectionList
              sections={sections}
              keyExtractor={(item) => item.id}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              showsVerticalScrollIndicator={false}
              stickySectionHeadersEnabled={false}
              contentContainerStyle={styles.listContent}
              ListEmptyComponent={
                <Card style={styles.emptyCard}>
                  <AppText variant="small" tone="muted" align="center">
                    {t('assistant.sessionsEmpty')}
                  </AppText>
                </Card>
              }
              renderSectionHeader={({ section }) => (
                <AppText
                  variant="caption"
                  tone="faint"
                  style={[styles.sectionHeader, { textAlign: direction.textAlign }]}>
                  {t(section.titleKey)}
                </AppText>
              )}
              renderItem={({ item }) => {
                const isActive = item.id === activeId;
                const isEditing = editingId === item.id;
                const personaKey = PERSONA_LABEL_KEYS[normalizePersona(item.persona)];
                const stamp = item.updated_at || item.created_at;

                if (isEditing) {
                  return (
                    <View
                      style={[
                        styles.rowCard,
                        {
                          flexDirection: direction.row,
                          backgroundColor: theme.surface,
                          borderColor: theme.accent,
                        },
                      ]}>
                      <TextInput
                        value={editTitle}
                        onChangeText={setEditTitle}
                        placeholder={t('assistant.renamePlaceholder')}
                        placeholderTextColor={theme.textFaint}
                        autoFocus
                        maxLength={80}
                        returnKeyType="done"
                        onSubmitEditing={commitRename}
                        style={[
                          styles.renameInput,
                          {
                            color: theme.text,
                            textAlign: direction.textAlign,
                            backgroundColor: theme.surfaceSunken,
                            borderColor: theme.border,
                          },
                        ]}
                      />
                      <Pressable
                        onPress={commitRename}
                        accessibilityRole="button"
                        accessibilityLabel={t('common.save')}
                        style={[styles.rowIconHit, { backgroundColor: theme.accentSoft }]}>
                        <Icon name="checkmark-outline" size={18} color={theme.accentText} />
                      </Pressable>
                      <Pressable
                        onPress={() => setEditingId(null)}
                        accessibilityRole="button"
                        accessibilityLabel={t('common.cancel')}
                        style={styles.rowIconHit}>
                        <Icon name="close-outline" size={18} color={theme.textMuted} />
                      </Pressable>
                    </View>
                  );
                }

                return (
                  <View
                    style={[
                      styles.rowCard,
                      {
                        flexDirection: direction.row,
                        backgroundColor: isActive ? theme.accentSoft : theme.surface,
                        borderColor: isActive ? theme.accent : theme.border,
                      },
                    ]}>
                    <Pressable
                      onPress={() => onSelect(item)}
                      accessibilityRole="button"
                      accessibilityLabel={item.title}
                      style={({ pressed }) => [
                        styles.rowMain,
                        { opacity: pressed ? 0.7 : 1 },
                      ]}>
                      <AppText variant="bodyStrong" numberOfLines={1}>
                        {item.title || t('assistant.untitledSession')}
                      </AppText>
                      <View style={[styles.rowMeta, { flexDirection: direction.row }]}>
                        <Badge label={t(personaKey)} tone={isActive ? 'accent' : 'neutral'} />
                        {stamp ? (
                          <AppText variant="caption" tone="faint">
                            {relativeTime(stamp)}
                          </AppText>
                        ) : null}
                      </View>
                    </Pressable>

                    <View style={[styles.rowActions, { flexDirection: direction.row }]}>
                      <Pressable
                        onPress={() => {
                          setEditingId(item.id);
                          setEditTitle(item.title);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={t('assistant.renameSession')}
                        hitSlop={6}
                        style={({ pressed }) => [styles.rowIconHit, { opacity: pressed ? 0.6 : 1 }]}>
                        <Icon name="pencil-outline" size={17} color={theme.textMuted} />
                      </Pressable>
                      <Pressable
                        onPress={() => confirmDelete(item)}
                        accessibilityRole="button"
                        accessibilityLabel={t('assistant.deleteSession')}
                        hitSlop={6}
                        style={({ pressed }) => [styles.rowIconHit, { opacity: pressed ? 0.6 : 1 }]}>
                        <Icon name="trash-outline" size={17} color={theme.danger} />
                      </Pressable>
                    </View>
                  </View>
                );
              }}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '84%',
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.sm,
  },
  handleWrap: {
    alignItems: 'center',
    paddingBottom: spacing.md,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: radius.pill,
  },
  sheetHeader: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.md,
  },
  newBtn: {
    paddingHorizontal: spacing.md,
  },
  iconBtn: {
    width: hitTarget.min,
    height: hitTarget.min,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchRow: {
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.xl,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.md,
    minHeight: hitTarget.min,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: spacing.sm,
  },
  clearBtn: {
    width: hitTarget.min - 8,
    height: hitTarget.min - 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statePad: {
    paddingHorizontal: spacing.xl,
  },
  listContent: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xl,
    gap: spacing.sm,
  },
  sectionHeader: {
    marginTop: spacing.sm,
    marginBottom: spacing.xxs,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  emptyCard: {
    marginTop: spacing.md,
  },
  rowCard: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingStart: spacing.md,
    paddingEnd: spacing.xs,
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  rowMain: {
    flex: 1,
    gap: spacing.xs,
    minHeight: hitTarget.min,
    justifyContent: 'center',
  },
  rowMeta: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  rowActions: {
    alignItems: 'center',
  },
  rowIconHit: {
    width: hitTarget.min,
    height: hitTarget.min,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  renameInput: {
    flex: 1,
    fontSize: 15,
    minHeight: hitTarget.min,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
