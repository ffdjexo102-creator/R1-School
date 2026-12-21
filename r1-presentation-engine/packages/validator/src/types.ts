import type { DeckDocument, DesignTokens } from '@r1/contracts';

export type ValidationIssueCode =
  | 'SLIDE_OVERFLOW'
  | 'ELEMENT_OVERLAP'
  | 'SAFE_MARGIN_VIOLATION'
  | 'WHITESPACE_BELOW_MINIMUM'
  | 'MIN_FONT_FLOOR_VIOLATION'
  | 'HEADLINE_LINE_LIMIT'
  | 'ORPHAN_WORD'
  | 'BIDI_DIRECTION_MISMATCH';

export type ValidationSeverity = 'error' | 'warning';

export interface ValidationIssue {
  code: ValidationIssueCode;
  severity: ValidationSeverity;
  slideId: string;
  slideIndex: number;
  elementId?: string;
  relatedElementId?: string;
  message: string;
  metrics?: Record<string, number | string>;
}

export interface SlideValidationReport {
  slideId: string;
  slideIndex: number;
  passed: boolean;
  dir: 'ltr' | 'rtl';
  whitespaceRatio: number;
  issues: ValidationIssue[];
}

export interface DeckValidationReport {
  passed: boolean;
  errorCount: number;
  warningCount: number;
  slides: SlideValidationReport[];
}

export interface ValidatorAssetBinary {
  bytes: Uint8Array;
  mimeType: 'image/webp' | 'image/avif' | 'image/svg+xml';
}

export type ValidatorAssetMap = Record<string, ValidatorAssetBinary>;

export const MIN_BODY_FONT_PX = 16;
export const MIN_HEADLINE_FONT_PX = 28;
export const MIN_WHITESPACE_RATIO = 0.3;
export const SAFE_MARGIN_PX = 16;
export const MAX_HEADLINE_LINES = 2;
export const MAX_FLAGGED_SLIDES = 2;

export interface IUnifiedValidator {
  validateDeck(
    deck: DeckDocument,
    tokens: DesignTokens,
    assets?: ValidatorAssetMap,
  ): Promise<DeckValidationReport>;
  renderContactSheet(
    deck: DeckDocument,
    tokens: DesignTokens,
    assets?: ValidatorAssetMap,
  ): Promise<Uint8Array>;
  renderSlideScreenshots(
    deck: DeckDocument,
    tokens: DesignTokens,
    slideIds: string[],
    assets?: ValidatorAssetMap,
  ): Promise<Array<{ slideId: string; png: Uint8Array }>>;
  close(): Promise<void>;
}
