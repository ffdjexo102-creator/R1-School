/**
 * Pure React Native Markdown renderer for Study Assistant responses.
 *
 * Parses headings, lists, blockquotes, horizontal dividers, pipe tables,
 * fenced code blocks (with language tag + 1-tap copy), bold, italic,
 * inline code pills, and markdown links in O(n) linear passes without any
 * heavy HTML/WebView runtime overhead, and tolerates unclosed fences mid-stream.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppText, Icon } from '@/design/components';
import { useTheme } from '@/design/theme';
import { fontFamily, radius, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';
import { copyTextToClipboard } from '@/lib/native/media';
import { MathRenderer } from './MathRenderer';

type BlockNode =
  | { kind: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'code'; language: string; code: string }
  | { kind: 'math'; tex: string }
  | { kind: 'list'; ordered: boolean; items: { marker: string; text: string }[] }
  | { kind: 'quote'; text: string }
  | { kind: 'divider' }
  | { kind: 'table'; headers: string[]; rows: string[][] };

type InlineToken =
  | { kind: 'text'; text: string }
  | { kind: 'bold'; text: string }
  | { kind: 'italic'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'math'; tex: string }
  | { kind: 'link'; label: string; url: string };

const HEADING_RE = /^(#{1,4})\s+(.+)$/;
const UNORDERED_RE = /^[-*•]\s+(.+)$/;
const ORDERED_RE = /^(\d+)[.)]\s+(.+)$/;
const QUOTE_RE = /^>\s?(.*)$/;
const DIVIDER_RE = /^([-*_])\1{2,}$/;
const FENCE_RE = /^```([a-zA-Z0-9_+-]*)\s*$/;
const TABLE_SEP_RE = /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/;

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

export function parseMarkdownBlocks(source: string): BlockNode[] {
  if (!source) return [];
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const blocks: BlockNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Block display math: $$...$$ or \[...\] (single-line or multi-line, streaming-safe)
    if (trimmed.startsWith('$$') || trimmed.startsWith('\\[')) {
      const openDelim = trimmed.startsWith('$$') ? '$$' : '\\[';
      const closeDelim = openDelim === '$$' ? '$$' : '\\]';
      const afterOpen = trimmed.slice(openDelim.length);
      const sameLineClose = afterOpen.indexOf(closeDelim);
      if (sameLineClose !== -1) {
        const tex = afterOpen.slice(0, sameLineClose).trim();
        if (tex) blocks.push({ kind: 'math', tex });
        const remainder = afterOpen.slice(sameLineClose + closeDelim.length).trim();
        if (remainder) {
          blocks.push({ kind: 'paragraph', text: remainder });
        }
        i += 1;
        continue;
      }
      const mathLines: string[] = [];
      if (afterOpen.trim()) mathLines.push(afterOpen.trim());
      i += 1;
      while (i < lines.length && !lines[i].includes(closeDelim)) {
        mathLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && lines[i].includes(closeDelim)) {
        const endIdx = lines[i].indexOf(closeDelim);
        const beforeClose = lines[i].slice(0, endIdx).trim();
        if (beforeClose) mathLines.push(beforeClose);
        i += 1;
      }
      const tex = mathLines.join('\n').trim();
      if (tex) blocks.push({ kind: 'math', tex });
      continue;
    }

    // Fenced code block (also gracefully closes unclosed fences during streaming)
    const fenceMatch = FENCE_RE.exec(trimmed);
    if (fenceMatch) {
      const language = (fenceMatch[1] || '').toLowerCase();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && lines[i].trim().startsWith('```')) {
        i += 1;
      }
      blocks.push({ kind: 'code', language, code: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (DIVIDER_RE.test(trimmed)) {
      blocks.push({ kind: 'divider' });
      i += 1;
      continue;
    }

    // Headings
    const headingMatch = HEADING_RE.exec(trimmed);
    if (headingMatch) {
      blocks.push({
        kind: 'heading',
        level: Math.min(4, headingMatch[1].length) as 1 | 2 | 3 | 4,
        text: headingMatch[2].trim(),
      });
      i += 1;
      continue;
    }

    // Blockquote
    if (QUOTE_RE.test(trimmed)) {
      const quoteLines: string[] = [];
      while (i < lines.length) {
        const m = QUOTE_RE.exec(lines[i].trim());
        if (!m) break;
        quoteLines.push(m[1]);
        i += 1;
      }
      blocks.push({ kind: 'quote', text: quoteLines.join('\n').trim() });
      continue;
    }

    // Pipe table (header + separator + rows)
    if (trimmed.includes('|') && i + 1 < lines.length && TABLE_SEP_RE.test(lines[i + 1])) {
      const headers = splitTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push({ kind: 'table', headers, rows });
      continue;
    }

    // Unordered or ordered list
    const ulMatch = UNORDERED_RE.exec(trimmed);
    const olMatch = ORDERED_RE.exec(trimmed);
    if (ulMatch || olMatch) {
      const ordered = Boolean(olMatch);
      const items: { marker: string; text: string }[] = [];
      while (i < lines.length) {
        const lineTrimmed = lines[i].trim();
        const m = ordered ? ORDERED_RE.exec(lineTrimmed) : UNORDERED_RE.exec(lineTrimmed);
        if (!m) break;
        items.push(
          ordered
            ? { marker: `${m[1]}.`, text: m[2].trim() }
            : { marker: '•', text: m[1].trim() },
        );
        i += 1;
      }
      blocks.push({ kind: 'list', ordered, items });
      continue;
    }

    // Paragraph (coalesce contiguous plain lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const tLine = lines[i].trim();
      if (
        !tLine ||
        FENCE_RE.test(tLine) ||
        tLine.startsWith('$$') ||
        tLine.startsWith('\\[') ||
        HEADING_RE.test(tLine) ||
        QUOTE_RE.test(tLine) ||
        DIVIDER_RE.test(tLine) ||
        UNORDERED_RE.test(tLine) ||
        ORDERED_RE.test(tLine)
      ) {
        break;
      }
      if (tLine.includes('|') && i + 1 < lines.length && TABLE_SEP_RE.test(lines[i + 1])) {
        break;
      }
      paraLines.push(tLine);
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({ kind: 'paragraph', text: paraLines.join(' ') });
    } else {
      i += 1;
    }
  }

  return blocks;
}

export function tokenizeInline(text: string): InlineToken[] {
  if (!text) return [];
  const tokens: InlineToken[] = [];
  let cursor = 0;

  // Safe, single-pass non-backtracking inline pattern scanner (supports inline LaTeX)
  const INLINE_RE =
    /(`[^`\n]+`|\\\([^)\n]+\\\)|\$(?!\s)[^$\n]*\S\$|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|\[[^\]\n]+\]\(https?:\/\/[^)\s]+\))/g;
  let match: RegExpExecArray | null;
  while ((match = INLINE_RE.exec(text)) !== null) {
    const raw = match[0];
    // Guard against treating two plain prices like "$10 and $20" as inline math
    if (raw.startsWith('$') && raw.endsWith('$')) {
      const inner = raw.slice(1, -1);
      if (/^\d+(?:[.,]\d+)?\s/.test(inner)) {
        continue;
      }
    }
    if (match.index > cursor) {
      tokens.push({ kind: 'text', text: text.slice(cursor, match.index) });
    }
    if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push({ kind: 'code', text: raw.slice(1, -1) });
    } else if (raw.startsWith('\\(') && raw.endsWith('\\)')) {
      tokens.push({ kind: 'math', tex: raw.slice(2, -2).trim() });
    } else if (raw.startsWith('$') && raw.endsWith('$')) {
      tokens.push({ kind: 'math', tex: raw.slice(1, -1).trim() });
    } else if (
      (raw.startsWith('**') && raw.endsWith('**')) ||
      (raw.startsWith('__') && raw.endsWith('__'))
    ) {
      tokens.push({ kind: 'bold', text: raw.slice(2, -2) });
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push({ kind: 'italic', text: raw.slice(1, -1) });
    } else if (raw.startsWith('[')) {
      const linkMatch = /^\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(raw);
      if (linkMatch) {
        tokens.push({ kind: 'link', label: linkMatch[1], url: linkMatch[2] });
      } else {
        tokens.push({ kind: 'text', text: raw });
      }
    }
    cursor = match.index + raw.length;
  }
  if (cursor < text.length) {
    tokens.push({ kind: 'text', text: text.slice(cursor) });
  }
  return tokens;
}

function InlineText({
  text,
  baseStyle,
}: {
  text: string;
  baseStyle?: Record<string, unknown>;
}) {
  const theme = useTheme().theme;
  const { direction } = useI18n();
  const tokens = useMemo(() => tokenizeInline(text), [text]);

  return (
    <Text
      selectable
      style={[
        styles.inlineBase,
        { color: theme.text, textAlign: direction.textAlign },
        baseStyle,
      ]}>
      {tokens.map((tok, idx) => {
        if (tok.kind === 'bold') {
          return (
            <Text key={idx} style={styles.bold}>
              {tok.text}
            </Text>
          );
        }
        if (tok.kind === 'italic') {
          return (
            <Text key={idx} style={styles.italic}>
              {tok.text}
            </Text>
          );
        }
        if (tok.kind === 'code') {
          return (
            <Text
              key={idx}
              style={[
                styles.inlineCode,
                {
                  backgroundColor: theme.surfaceSunken,
                  color: theme.text,
                },
              ]}>
              {` ${tok.text} `}
            </Text>
          );
        }
        if (tok.kind === 'math') {
          return (
            <MathRenderer key={idx} tex={tok.tex} />
          );
        }
        if (tok.kind === 'link') {
          return (
            <Text
              key={idx}
              onPress={() => void Linking.openURL(tok.url).catch(() => undefined)}
              style={[styles.link, { color: theme.accentText }]}>
              {tok.label}
            </Text>
          );
        }
        return tok.text;
      })}
    </Text>
  );
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const theme = useTheme().theme;
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const codeSurface = theme.scheme === 'dark' ? '#171513' : '#F2ECE1';
  const codeHeader = theme.scheme === 'dark' ? '#201D1A' : '#E9E1D3';

  const onCopy = () => {
    void copyTextToClipboard(code).then((ok) => {
      if (ok) {
        setCopied(true);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => setCopied(false), 1600);
      }
    });
  };

  return (
    <View
      style={[
        styles.codeBox,
        { backgroundColor: codeSurface, borderColor: theme.border },
      ]}>
      <View style={[styles.codeTopBar, { backgroundColor: codeHeader, borderBottomColor: theme.border }]}>
        <AppText variant="caption" tone="muted" style={styles.codeLang}>
          {language || 'code'}
        </AppText>
        <Pressable
          onPress={onCopy}
          accessibilityRole="button"
          accessibilityLabel={t('assistant.copyCode')}
          hitSlop={8}
          style={({ pressed }) => [styles.codeCopyBtn, { opacity: pressed ? 0.65 : 1 }]}>
          <Icon
            name={copied ? 'checkmark-outline' : 'copy-outline'}
            size={14}
            color={copied ? theme.accentText : theme.textMuted}
          />
          <AppText variant="caption" style={{ color: copied ? theme.accentText : theme.textMuted }}>
            {copied ? t('common.copied') : t('common.copy')}
          </AppText>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.codeScroll}>
        <Text selectable style={[styles.codeBody, { color: theme.text }]}>
          {code}
        </Text>
      </ScrollView>
    </View>
  );
}

export interface AssistantMarkdownProps {
  content: string;
}

export function AssistantMarkdown({ content }: AssistantMarkdownProps) {
  const theme = useTheme().theme;
  const { direction } = useI18n();
  const blocks = useMemo(() => parseMarkdownBlocks(content), [content]);

  if (blocks.length === 0) return null;

  return (
    <View style={styles.container}>
      {blocks.map((block, index) => {
        if (block.kind === 'math') {
          return <MathRenderer key={index} tex={block.tex} display />;
        }
        if (block.kind === 'code') {
          return <CodeBlock key={index} language={block.language} code={block.code} />;
        }
        if (block.kind === 'divider') {
          return (
            <View
              key={index}
              style={[styles.divider, { backgroundColor: theme.border }]}
            />
          );
        }
        if (block.kind === 'heading') {
          const sizeStyle =
            block.level === 1
              ? styles.h1
              : block.level === 2
                ? styles.h2
                : styles.h3;
          return <InlineText key={index} text={block.text} baseStyle={sizeStyle} />;
        }
        if (block.kind === 'quote') {
          return (
            <View
              key={index}
              style={[
                styles.quoteBox,
                {
                  borderStartColor: theme.accent,
                  backgroundColor: theme.surfaceSunken,
                },
              ]}>
              <InlineText text={block.text} baseStyle={{ color: theme.textMuted }} />
            </View>
          );
        }
        if (block.kind === 'list') {
          return (
            <View key={index} style={styles.list}>
              {block.items.map((item, itemIdx) => (
                <View key={itemIdx} style={[styles.listRow, { flexDirection: direction.row }]}>
                  <Text
                    style={[
                      styles.listMarker,
                      { color: block.ordered ? theme.textMuted : theme.accentText },
                    ]}>
                    {item.marker}
                  </Text>
                  <View style={styles.flex}>
                    <InlineText text={item.text} />
                  </View>
                </View>
              ))}
            </View>
          );
        }
        if (block.kind === 'table') {
          return (
            <ScrollView
              key={index}
              horizontal
              showsHorizontalScrollIndicator={false}
              style={[styles.tableWrap, { borderColor: theme.border }]}>
              <View>
                <View
                  style={[
                    styles.tableRow,
                    { backgroundColor: theme.surfaceSunken, borderBottomColor: theme.border },
                  ]}>
                  {block.headers.map((head, hIdx) => (
                    <View key={hIdx} style={styles.tableCell}>
                      <InlineText text={head} baseStyle={styles.bold} />
                    </View>
                  ))}
                </View>
                {block.rows.map((row, rIdx) => (
                  <View
                    key={rIdx}
                    style={[
                      styles.tableRow,
                      rIdx < block.rows.length - 1 ? { borderBottomColor: theme.border } : undefined,
                    ]}>
                    {block.headers.map((_, cIdx) => (
                      <View key={cIdx} style={styles.tableCell}>
                        <InlineText text={row[cIdx] ?? ''} />
                      </View>
                    ))}
                  </View>
                ))}
              </View>
            </ScrollView>
          );
        }
        return <InlineText key={index} text={block.text} />;
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { gap: spacing.sm },
  inlineBase: {
    fontSize: 16,
    lineHeight: 24,
    fontFamily: fontFamily.sans,
  },
  h1: {
    fontSize: 21,
    lineHeight: 28,
    fontWeight: '700',
    marginTop: spacing.xs,
  },
  h2: {
    fontSize: 18,
    lineHeight: 25,
    fontWeight: '700',
    marginTop: spacing.xs,
  },
  h3: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    marginTop: spacing.xxs,
  },
  bold: { fontWeight: '700' },
  italic: { fontStyle: 'italic' },
  inlineCode: {
    fontFamily: fontFamily.mono,
    fontSize: 14,
    borderRadius: radius.xs,
  },
  link: {
    textDecorationLine: 'underline',
    fontWeight: '500',
  },
  codeBox: {
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    direction: 'ltr',
  },
  codeTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  codeLang: {
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  codeCopyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
  codeScroll: {
    padding: spacing.md,
  },
  codeBody: {
    fontFamily: fontFamily.mono,
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'left',
  },
  quoteBox: {
    borderStartWidth: 3,
    paddingStart: spacing.md,
    paddingEnd: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: spacing.xs,
  },
  list: { gap: spacing.xs },
  listRow: {
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  listMarker: {
    minWidth: 16,
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '600',
  },
  tableWrap: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
  },
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tableCell: {
    width: 140,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
});
