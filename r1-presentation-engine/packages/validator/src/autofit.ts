import { DeckDocumentSchema, type DeckDocument, type SlideElement } from '@r1/contracts';
import type { DeckValidationReport } from './types';

export interface AutoFitFixRecord {
  slideId: string;
  elementId?: string;
  issueCode: string;
  description: string;
}

export interface AutoFitResult {
  deck: DeckDocument;
  appliedFixes: AutoFitFixRecord[];
  needsConditionalRepair: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function findElement(elements: SlideElement[], id: string): SlideElement | undefined {
  return elements.find((e) => e.id === id);
}

/**
 * Deterministic Safe Auto-Fit (Spec §4.4):
 * Fixes safe layout & typography issues BEFORE spending any Conditional Repair AI call.
 * - Never deletes meaningful content.
 * - Never reduces font sizes below 16px body / 28px headline floors.
 */
export function runSafeAutoFit(deck: DeckDocument, report: DeckValidationReport): AutoFitResult {
  const next: DeckDocument = structuredClone(deck);
  const appliedFixes: AutoFitFixRecord[] = [];
  let needsConditionalRepair = false;

  for (const slideReport of report.slides) {
    const slide = next.slides[slideReport.slideIndex];
    if (!slide) continue;

    for (const issue of slideReport.issues) {
      if (issue.severity !== 'error') continue;

      if (issue.code === 'BIDI_DIRECTION_MISMATCH') {
        slide.dir = 'rtl';
        appliedFixes.push({
          slideId: slide.id,
          issueCode: issue.code,
          description: 'Set slide direction to "rtl" for Arabic text',
        });
        continue;
      }

      if (issue.code === 'ELEMENT_OVERLAP' && issue.elementId && issue.relatedElementId) {
        const a = findElement(slide.elements, issue.elementId);
        const b = findElement(slide.elements, issue.relatedElementId);
        if (a && b) {
          // Try shifting b downward into remaining vertical grid rows without deleting anything
          const requiredRow = a.gridArea.rowStart + a.gridArea.rowSpan;
          if (requiredRow + b.gridArea.rowSpan - 1 <= 8) {
            b.gridArea.rowStart = requiredRow;
            appliedFixes.push({
              slideId: slide.id,
              elementId: b.id,
              issueCode: issue.code,
              description: `Shifted "${b.id}" down to row ${requiredRow} to eliminate overlap with "${a.id}"`,
            });
            continue;
          }
          // Otherwise partition horizontally inside the 12-column grid
          const halfSpan = Math.max(1, Math.floor((12 - a.gridArea.colStart + 1) / 2));
          if (a.gridArea.colStart + halfSpan * 2 - 1 <= 12) {
            a.gridArea.colSpan = halfSpan;
            b.gridArea.colStart = a.gridArea.colStart + halfSpan;
            b.gridArea.colSpan = halfSpan;
            appliedFixes.push({
              slideId: slide.id,
              elementId: b.id,
              issueCode: issue.code,
              description: `Partitioned "${a.id}" and "${b.id}" side-by-side (${halfSpan} cols each)`,
            });
            continue;
          }
          // Fallback: trim vertical span of element a if > 2 rows
          if (a.gridArea.rowSpan > 2) {
            a.gridArea.rowSpan -= 1;
            b.gridArea.rowStart = clamp(a.gridArea.rowStart + a.gridArea.rowSpan, 1, 8);
            b.gridArea.rowSpan = clamp(b.gridArea.rowSpan, 1, 9 - b.gridArea.rowStart);
            appliedFixes.push({
              slideId: slide.id,
              elementId: a.id,
              issueCode: issue.code,
              description: `Trimmed "${a.id}" rowSpan to separate overlapping "${b.id}"`,
            });
            continue;
          }
        }
        needsConditionalRepair = true;
        continue;
      }

      if (issue.code === 'WHITESPACE_BELOW_MINIMUM') {
        // Shrink largest full-width / tall slots by 1 col or 1 row to reclaim whitespace
        const sorted = [...slide.elements].sort(
          (x, y) => y.gridArea.colSpan * y.gridArea.rowSpan - x.gridArea.colSpan * x.gridArea.rowSpan,
        );
        let adjusted = false;
        for (const el of sorted) {
          if (el.gridArea.colSpan > 6) {
            el.gridArea.colSpan -= 2;
            adjusted = true;
            appliedFixes.push({
              slideId: slide.id,
              elementId: el.id,
              issueCode: issue.code,
              description: `Reduced "${el.id}" colSpan by 2 to restore >=30% whitespace`,
            });
            break;
          }
          if (el.gridArea.rowSpan > 3) {
            el.gridArea.rowSpan -= 1;
            adjusted = true;
            appliedFixes.push({
              slideId: slide.id,
              elementId: el.id,
              issueCode: issue.code,
              description: `Reduced "${el.id}" rowSpan by 1 to restore >=30% whitespace`,
            });
            break;
          }
        }
        if (!adjusted) needsConditionalRepair = true;
        continue;
      }

      if (issue.code === 'SLIDE_OVERFLOW' && issue.elementId) {
        const el = findElement(slide.elements, issue.elementId);
        if (el) {
          // Step down BodyText size safely (lg -> md -> sm; sm is strictly 16px floor!)
          if (el.primitive === 'BodyText' && el.props.size !== 'sm') {
            el.props.size = el.props.size === 'lg' ? 'md' : 'sm';
            appliedFixes.push({
              slideId: slide.id,
              elementId: el.id,
              issueCode: issue.code,
              description: `Stepped BodyText "${el.id}" size down to "${el.props.size}" (above 16px floor)`,
            });
            continue;
          }
          // Expand vertical rowSpan if space exists below
          if (el.gridArea.rowStart + el.gridArea.rowSpan <= 8) {
            el.gridArea.rowSpan += 1;
            appliedFixes.push({
              slideId: slide.id,
              elementId: el.id,
              issueCode: issue.code,
              description: `Expanded "${el.id}" rowSpan to ${el.gridArea.rowSpan} to absorb overflow`,
            });
            continue;
          }
        }
        // Unresolvable overflow -> requires Conditional Repair Call (shorten copy or split slide)
        needsConditionalRepair = true;
        continue;
      }

      if (issue.code === 'MIN_FONT_FLOOR_VIOLATION') {
        needsConditionalRepair = true;
        continue;
      }

      if (issue.code === 'SAFE_MARGIN_VIOLATION') {
        needsConditionalRepair = true;
      }
    }
  }

  const parsed = DeckDocumentSchema.safeParse(next);
  if (!parsed.success) {
    return {
      deck,
      appliedFixes: [],
      needsConditionalRepair: true,
    };
  }

  return {
    deck: parsed.data,
    appliedFixes,
    needsConditionalRepair,
  };
}
