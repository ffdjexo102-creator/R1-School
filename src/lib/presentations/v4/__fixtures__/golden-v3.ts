// ─── Golden Fixtures: Existing R1 Presentation Formats (v1 & v3) ─────────────
// Built using the unmodified R1 schema, commands, themes, and validator so tests
// prove lossless v3-to-v4 migration without synthetic shortcuts.

import { applyCommand } from '../../ops';
import { createPresentation, textFromString, type Presentation } from '../../schema';
import { applyTheme, getTheme } from '../../themes';

/** Pre-v2 legacy presentation (schemaVersion = 1, native elements only). */
export function createGoldenV1LegacyDeck(): Record<string, unknown> {
  let doc = createPresentation('Classical Mechanics Primer', 'owner-user-1');
  doc = { ...doc, id: 'pres_golden_v1_001' };
  doc = applyCommand(doc, {
    type: 'create_slide',
    label: 'cover',
    payload: { slideId: 'slide-v1-1', name: 'Laws of Motion' },
  });
  doc = applyCommand(doc, {
    type: 'add_element',
    label: 'heading',
    payload: {
      slideId: 'slide-v1-1',
      kind: 'heading',
      x: 80,
      y: 90,
      w: 960,
      h: 96,
      props: { text: textFromString('Newtonian Mechanics') },
    },
  });
  doc = applyCommand(doc, {
    type: 'add_element',
    label: 'body',
    payload: {
      slideId: 'slide-v1-1',
      kind: 'paragraph',
      x: 80,
      y: 210,
      w: 840,
      h: 160,
      props: { text: textFromString('Force equals mass times acceleration in an inertial frame.') },
    },
  });

  const raw = JSON.parse(JSON.stringify(doc)) as Record<string, unknown>;
  raw.schemaVersion = 1;
  delete raw.story;
  const firstSlide = (raw.slides as Array<Record<string, unknown>>)[0];
  delete firstSlide.buildMode;
  delete firstSlide.narrative;
  delete firstSlide.source;
  return raw;
}

/** Rich v3 native deck with theme, charts, tables, timelines, diagrams, groups, and animations. */
export function createGoldenV3NativeDeck(): Presentation {
  let doc = createPresentation('R1 Research Annual Brief', 'owner-user-1');
  doc = { ...doc, id: 'pres_golden_v3_native' };

  doc = applyCommand(doc, {
    type: 'create_slide',
    label: 'cover',
    payload: { slideId: 'slide-v3-cover', name: 'Cover' },
  });
  doc = applyCommand(doc, {
    type: 'add_element',
    label: 'title',
    payload: {
      slideId: 'slide-v3-cover',
      kind: 'slide-title',
      x: 80,
      y: 120,
      w: 920,
      h: 110,
      props: { text: textFromString('Annual Research Synthesis') },
    },
  });
  doc = applyCommand(doc, {
    type: 'add_element',
    label: 'stat',
    payload: {
      slideId: 'slide-v3-cover',
      kind: 'stat-card',
      x: 80,
      y: 280,
      w: 360,
      h: 180,
      props: { text: textFromString('98.4% Accuracy') },
    },
  });

  const coverIds = doc.slides[0].elements.map((e) => e.id);
  doc = applyCommand(doc, {
    type: 'group',
    label: 'group-hero',
    payload: { slideId: 'slide-v3-cover', elementIds: coverIds },
  });
  doc = applyCommand(doc, {
    type: 'set_animation',
    label: 'animate-title',
    payload: {
      slideId: 'slide-v3-cover',
      elementId: coverIds[0],
      animation: {
        entrance: { type: 'fade', duration: 0.5, delay: 0.1, easing: 'ease-out', start: 'onClick' },
      },
    },
  });
  doc = applyCommand(doc, {
    type: 'set_slide_build_mode',
    label: 'manual-build',
    payload: { slideId: 'slide-v3-cover', mode: 'manual' },
  });
  doc = applyCommand(doc, {
    type: 'set_slide_notes',
    label: 'notes',
    payload: { slideId: 'slide-v3-cover', notes: 'Welcome attendees and frame key metrics.' },
  });

  // Slide 2: structured data widgets
  doc = applyCommand(doc, {
    type: 'create_slide',
    label: 'data-slide',
    payload: { slideId: 'slide-v3-data', name: 'Quarterly Results' },
  });
  doc = applyCommand(doc, {
    type: 'add_element',
    label: 'chart',
    payload: {
      slideId: 'slide-v3-data',
      kind: 'bar-chart',
      x: 64,
      y: 120,
      w: 540,
      h: 360,
      props: {
        chartData: {
          labels: ['Q1', 'Q2', 'Q3', 'Q4'],
          series: [{ name: 'Enrollment', values: [120, 165, 210, 260], color: '#047857' }],
        },
      },
    },
  });
  doc = applyCommand(doc, {
    type: 'add_element',
    label: 'table',
    payload: {
      slideId: 'slide-v3-data',
      kind: 'table',
      x: 640,
      y: 120,
      w: 560,
      h: 220,
      props: {
        tableData: {
          headers: ['Program', 'Cohort'],
          rows: [
            ['Physics', '420'],
            ['CS', '615'],
          ],
          style: {},
          cells: { '1:1': { color: '#047857' } },
        },
      },
    },
  });
  doc = applyCommand(doc, {
    type: 'add_element',
    label: 'diagram',
    payload: {
      slideId: 'slide-v3-data',
      kind: 'flowchart',
      x: 640,
      y: 370,
      w: 560,
      h: 260,
      props: {
        diagramData: {
          title: 'Pipeline',
          nodes: [
            { id: 'n1', label: 'Ingest' },
            { id: 'n2', label: 'Verify' },
          ],
          edges: [{ id: 'e1', from: 'n1', to: 'n2', label: 'ok' }],
        },
      },
    },
  });
  doc = applyCommand(doc, {
    type: 'set_slide_transition',
    label: 'morph-transition',
    payload: { slideId: 'slide-v3-data', transition: 'morph', duration: 0.6 },
  });

  doc = applyTheme(doc, getTheme('R1 Editorial'));
  return {
    ...doc,
    story: {
      topic: 'R1 Annual Research Synthesis',
      audience: 'Faculty & Leadership',
      goal: 'Present verified learning outcomes',
      tone: 'Editorial, evidence-driven',
    },
  };
}

/** Hybrid v3 deck combining sanitized `slide.source` scene, custom html block, story, and sharing token. */
export function createGoldenV3HybridSourcedDeck(): Presentation {
  let doc = createPresentation('Neural Scaling Laws', 'owner-user-2');
  doc = { ...doc, id: 'pres_golden_v3_hybrid' };
  doc = applyCommand(doc, {
    type: 'create_slide',
    label: 'scene-slide',
    payload: { slideId: 'slide-hybrid-1', name: 'Overview' },
  });
  doc = applyCommand(doc, {
    type: 'set_slide_source',
    label: 'authored-scene',
    payload: {
      slideId: 'slide-hybrid-1',
      source: {
        html: '<section class="r1-scene"><h1 data-r1-id="hero-title">Neural Scaling Laws</h1><p>Compute, data, and parameter frontiers.</p></section>',
        css: '.r1-scene h1 { color: var(--r1-text, #111111); }',
        js: '',
      },
      narrative: {
        purpose: 'Establish thesis visually',
        keyMessage: 'Predictable power-law scaling',
        role: 'cover',
      },
    },
  });
  doc = applyCommand(doc, {
    type: 'add_element',
    label: 'overlay-caption',
    payload: {
      slideId: 'slide-hybrid-1',
      kind: 'caption',
      x: 80,
      y: 630,
      w: 500,
      h: 40,
      props: { text: textFromString('Source: R1 Benchmark Suite') },
    },
  });
  doc = applyCommand(doc, {
    type: 'add_element',
    label: 'custom-widget',
    payload: {
      slideId: 'slide-hybrid-1',
      kind: 'html',
      x: 820,
      y: 520,
      w: 360,
      h: 140,
      props: {
        code: {
          html: '<div class="badge" data-label="compute">10^24 FLOPs</div>',
          css: '.badge { padding: 12px; border-radius: 8px; }',
          js: '',
        },
      },
    },
  });

  return {
    ...doc,
    sharing: {
      visibility: 'link',
      linkRole: 'view',
      token: 'secret-token-never-export-into-r1pt-package',
      tokenHash: 'abcdef0123456789abcdef0123456789',
      shareId: 'share-123',
      updatedAt: '2026-12-06T00:00:00.000Z',
    },
    comments: [
      {
        id: 'cmt-1',
        slideId: 'slide-hybrid-1',
        author: 'Reviewer',
        body: 'Verify axis units before publishing.',
        createdAt: '2026-12-06T00:00:00.000Z',
      },
    ],
  };
}
