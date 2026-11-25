/**
 * Slide inspector — edit the selected slide's identity, source and notes.
 *
 * A slide is three source files plus speaker notes, which is what the web
 * editor manipulates; the phone exposes the same four surfaces rather than a
 * reduced subset, because a deck edited on a phone has to survive being opened
 * on a laptop. Every change goes through the tested `deck.ts` mutators, so a
 * stray tap can never corrupt the document.
 *
 * The preview sits above the editors: on a phone the canvas is the feedback
 * loop, and hiding it behind a tab makes editing blind.
 */

import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Button, Card, TextField } from '@/design/components';
import { spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';

import type { DeckDocument } from '../deck-api';
import { findSlide, renameSlide, setSlideNotes, setSlideSource, toggleHidden } from '../deck';
import { SlidePreview } from './SlidePreview';

type SourceTab = 'html' | 'css' | 'js' | 'notes';

const TABS: { id: SourceTab; labelKey: 'presentations.htmlLabel' | 'presentations.cssLabel' | 'presentations.jsLabel' | 'presentations.notes' }[] = [
  { id: 'html', labelKey: 'presentations.htmlLabel' },
  { id: 'css', labelKey: 'presentations.cssLabel' },
  { id: 'js', labelKey: 'presentations.jsLabel' },
  { id: 'notes', labelKey: 'presentations.notes' },
];

export interface SlideInspectorProps {
  document: DeckDocument;
  slideId: string;
  deckTitle: string;
  onDocumentChange: (next: DeckDocument) => void;
}

export function SlideInspector({ document, slideId, deckTitle, onDocumentChange }: SlideInspectorProps) {
  const { t } = useI18n();
  const [tab, setTab] = useState<SourceTab>('html');

  const slide = findSlide(document, slideId);
  if (!slide) {
    return (
      <Card style={styles.card}>
        <AppText variant="small" tone="muted">
          {t('presentations.emptyTitle')}
        </AppText>
      </Card>
    );
  }

  const rawNotes = typeof slide.notes === 'string' ? slide.notes : '';
  const rawHtml = typeof slide.source?.html === 'string' ? slide.source.html : '';
  const rawCss = typeof slide.source?.css === 'string' ? slide.source.css : '';
  const rawJs = typeof slide.source?.js === 'string' ? slide.source.js : '';

  const value =
    tab === 'notes'
      ? rawNotes
      : tab === 'html'
        ? rawHtml
        : tab === 'css'
          ? rawCss
          : rawJs;

  const handleChange = (text: string) => {
    if (tab === 'notes') onDocumentChange(setSlideNotes(document, slideId, text));
    else onDocumentChange(setSlideSource(document, slideId, { [tab]: text }));
  };

  return (
    <View style={styles.root}>
      <SlidePreview
        slide={slide}
        deckTitle={deckTitle}
        deckTheme={document.theme}
        style={styles.preview}
      />

      <TextField
        label={t('presentations.slideNameLabel')}
        value={typeof slide.name === 'string' ? slide.name : ''}
        onChangeText={(name) => onDocumentChange(renameSlide(document, slideId, name))}
        maxLength={120}
        style={styles.nameField}
      />

      <View style={styles.tabs}>
        {TABS.map((entry) => (
          <Button
            key={entry.id}
            label={t(entry.labelKey)}
            variant={tab === entry.id ? 'primary' : 'ghost'}
            fullWidth={false}
            onPress={() => setTab(entry.id)}
            style={styles.tab}
            testID={`slide-tab-${entry.id}`}
          />
        ))}
      </View>

      <TextField
        label={t(TABS.find((entry) => entry.id === tab)?.labelKey ?? 'presentations.htmlLabel')}
        value={value}
        onChangeText={handleChange}
        multiline
        // Code is direction-neutral: an LTR source box keeps HTML/CSS/JS
        // readable under an Arabic UI, where the surrounding layout mirrors.
        textAlign="left"
        textAlignVertical="top"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        style={styles.source}
        testID={`slide-source-${tab}`}
      />

      <Button
        label={slide.hidden ? t('presentations.showHidden') : t('presentations.hidden')}
        variant="secondary"
        icon={slide.hidden ? 'eye-outline' : 'eye-off-outline'}
        fullWidth={false}
        onPress={() => onDocumentChange(toggleHidden(document, slideId))}
        style={styles.hiddenButton}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.md },
  card: { gap: spacing.sm },
  preview: { marginBottom: spacing.xs },
  nameField: { marginTop: spacing.xs },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  tab: { minWidth: 76 },
  source: { minHeight: 168 },
  hiddenButton: { alignSelf: 'flex-start' },
});
