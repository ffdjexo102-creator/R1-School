/**
 * Sandboxed renderer and export toolbar for generated Course HTML documents.
 * Uses lazy `react-native-webview` with scripts disabled (documents are pure
 * formatted HTML), falling back to selectable plain text when WebView is absent.
 */

import React, { useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { AppText, Button, Card } from '@/design/components';
import { useTheme } from '@/design/theme';
import { radius, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';
import { copyTextToClipboard, shareTextFile } from '@/lib/native/media';

import { stripHtmlToText, type GeneratedCourseDocument } from './course-api';

const WebViewComponent = (() => {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-webview').WebView as React.ComponentType<Record<string, unknown>>;
  } catch {
    return null;
  }
})();

function buildHtmlDocument(
  title: string,
  bodyHtml: string,
  palette: { bg: string; text: string; muted: string; border: string; accent: string },
): string {
  if (/<html[\s>]/i.test(bodyHtml)) {
    return bodyHtml;
  }
  const safeTitle = title
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=2.0" />
<title>${safeTitle}</title>
<style>
  body {
    margin: 0;
    padding: 16px;
    background: ${palette.bg};
    color: ${palette.text};
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 16px;
    line-height: 1.55;
    word-wrap: break-word;
  }
  h1, h2, h3 { line-height: 1.25; margin-top: 1.1em; margin-bottom: 0.4em; }
  h1 { font-size: 1.4rem; }
  h2 { font-size: 1.15rem; }
  blockquote {
    margin: 12px 0;
    padding: 8px 12px;
    border-inline-start: 3px solid ${palette.accent};
    color: ${palette.muted};
  }
  table { width: 100%; border-collapse: collapse; margin: 12px 0; }
  th, td { border: 1px solid ${palette.border}; padding: 8px; text-align: start; }
  pre, code { background: rgba(128,128,128,0.12); padding: 2px 6px; border-radius: 4px; }
</style>
</head>
<body>${bodyHtml}</body>
</html>`;
}

export interface CourseDocumentViewProps {
  document: GeneratedCourseDocument;
  onReset?: () => void;
}

export function CourseDocumentView({ document, onReset }: CourseDocumentViewProps) {
  const { t, direction } = useI18n();
  const theme = useTheme().theme;
  const [copied, setCopied] = useState(false);

  const plainText = useMemo(() => stripHtmlToText(document.html), [document.html]);
  const fullHtml = useMemo(
    () =>
      buildHtmlDocument(document.title, document.html, {
        bg: theme.surface,
        text: theme.text,
        muted: theme.textMuted,
        border: theme.border,
        accent: theme.accent,
      }),
    [document.html, document.title, theme.accent, theme.border, theme.surface, theme.text, theme.textMuted],
  );

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(`${document.title}\n\n${plainText}`);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleExportHtml = async () => {
    const slug = (document.title || 'course-document').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    await shareTextFile({
      filename: `${slug || 'course'}.html`,
      content: fullHtml,
      mimeType: 'text/html',
      dialogTitle: document.title,
    }).catch(() => undefined);
  };

  const WebView = WebViewComponent;

  return (
    <Card style={styles.card}>
      <AppText variant="subheading">{document.title}</AppText>

      <View style={[styles.toolbar, { flexDirection: direction.row }]}>
        <Button
          label={copied ? t('common.copied') : t('common.copy')}
          icon={copied ? 'checkmark-outline' : 'copy-outline'}
          variant="secondary"
          fullWidth={false}
          onPress={() => void handleCopy()}
        />
        {Platform.OS !== 'web' ? (
          <Button
            label={t('courses.exportHtml')}
            icon="share-social-outline"
            variant="secondary"
            fullWidth={false}
            onPress={() => void handleExportHtml()}
          />
        ) : null}
        {onReset ? (
          <Button
            label={t('courses.reset')}
            icon="refresh-outline"
            variant="ghost"
            fullWidth={false}
            onPress={onReset}
          />
        ) : null}
      </View>

      {WebView ? (
        <View style={[styles.webviewFrame, { borderColor: theme.border }]}>
          <WebView
            originWhitelist={['*']}
            source={{ html: fullHtml }}
            javaScriptEnabled={false}
            domStorageEnabled={false}
            nestedScrollEnabled
            style={styles.webview}
          />
        </View>
      ) : (
        <Card style={{ backgroundColor: theme.surfaceSunken }}>
          <AppText variant="body" selectable>
            {plainText}
          </AppText>
        </Card>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  toolbar: { flexWrap: 'wrap', gap: spacing.sm },
  webviewFrame: {
    height: 460,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  webview: { flex: 1, backgroundColor: 'transparent' },
});
