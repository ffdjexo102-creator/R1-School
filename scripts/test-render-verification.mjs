// ─── Rendered-slide verification: real-browser regression run ────────────────
//
// Acceptance for Architecture v2.3 Phase 7's inspection loop is rendered
// evidence, not a green unit test. This script:
//
//   1. builds the fixture deck with the REAL pipeline (`runPipeline`) — the
//      same validate → translate → apply path the agent route uses;
//   2. mounts the REAL slide surface (`SlideScene`) in Chromium at desktop,
//      tablet and phone viewports;
//   3. measures every slide with the REAL `render-inspection` module, after
//      waiting for the reveal to actually finish;
//   4. turns that evidence into the REAL QualityReport blocks with
//      `render-verification`, and checks the contract invariants;
//   5. keeps the screenshots and a JSON report under
//      `screenshots/render-verification/`.
//
// It asserts both directions: broken slides must be FLAGGED with the right
// defect, and valid slides must NOT be rejected.
//
// Usage:  node scripts/test-render-verification.mjs
// Env:    PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chrome (optional)

import { build } from 'esbuild';
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const harnessDir = path.join(here, 'render-verification');
const rootDir = path.resolve(here, '..');
const outDir = path.join(rootDir, 'screenshots', 'render-verification');
const tmpDir = path.join(rootDir, '.tmp', 'render-verification');

const VIEWPORTS = [
  { key: 'desktop', width: 1440, height: 900 },
  { key: 'tablet', width: 820, height: 1180 },
  { key: 'mobile', width: 390, height: 844 },
];

// One transparent pixel; the "loaded asset" control image.
const OK_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const failures = [];
const notes = [];

function fail(message) {
  failures.push(message);
  console.error(`  ✗ ${message}`);
}

function pass(message) {
  console.log(`  ✓ ${message}`);
}

function chromiumExecutable() {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE) return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  const cacheRoot = process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, 'ms-playwright')
    : null;
  if (!cacheRoot || !fs.existsSync(cacheRoot)) return undefined;
  const candidates = fs.readdirSync(cacheRoot)
    .filter((d) => d.startsWith('chromium-'))
    .map((d) => path.join(cacheRoot, d, 'chrome-win64', 'chrome.exe'))
    .filter((p) => fs.existsSync(p));
  return candidates[0];
}

async function bundle() {
  fs.mkdirSync(tmpDir, { recursive: true });
  const alias = {
    name: 'harness-alias',
    setup(pluginBuild) {
      pluginBuild.onResolve({ filter: /^next\/image$/ }, () => ({
        path: path.join(harnessDir, 'next-image-shim.tsx'),
      }));
      pluginBuild.onResolve({ filter: /^@\// }, async (args) => pluginBuild.resolve(
        path.join(rootDir, 'src', args.path.slice(2)),
        { resolveDir: rootDir, kind: args.kind },
      ));
    },
  };

  await build({
    entryPoints: [path.join(harnessDir, 'harness-entry.tsx')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['chrome120'],
    jsx: 'automatic',
    outfile: path.join(tmpDir, 'harness.js'),
    plugins: [alias],
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'warning',
  });

  await build({
    entryPoints: [path.join(harnessDir, 'fixtures.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: ['node20'],
    outfile: path.join(tmpDir, 'fixtures.mjs'),
    plugins: [alias],
    logLevel: 'warning',
  });

  await build({
    entryPoints: [path.join(harnessDir, 'realdeck.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: ['node20'],
    outfile: path.join(tmpDir, 'realdeck.mjs'),
    plugins: [alias],
    logLevel: 'warning',
  });

  const fixtures = await import(pathToFileURL(path.join(tmpDir, 'fixtures.mjs')).href);
  const realdeck = await import(pathToFileURL(path.join(tmpDir, 'realdeck.mjs')).href);
  return { fixtures, realdeck, harnessSource: fs.readFileSync(path.join(tmpDir, 'harness.js'), 'utf8') };
}

const SHELL = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>R1 rendered-slide verification</title>
<style>
  /* The four Tailwind utilities ScaledSlide itself uses. Everything that
     matters for slide geometry is inline in the component; these keep the
     stage a real 16:9 box inside the harness page. */
  .relative { position: relative; }
  .w-full { width: 100%; }
  .aspect-video { aspect-ratio: 16 / 9; }
  .overflow-hidden { overflow: hidden; }
  html, body { margin: 0; padding: 0; background: #e5e7eb; }
  body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
  #r1-harness-root { width: min(100vw, 1280px); margin: 0 auto; }
  #r1-harness-root * { box-sizing: border-box; }
</style>
</head>
<body>
<div id="r1-harness-root"></div>
</body>
</html>`;

function startServer(harnessSource) {
  const server = http.createServer((req, res) => {
    const url = (req.url || '/').split('?')[0];
    if (url === '/' || url === '/index.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(SHELL);
      return;
    }
    if (url === '/harness.js') {
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' });
      res.end(harnessSource);
      return;
    }
    if (url === '/media/ok.png') {
      res.writeHead(200, { 'content-type': 'image/png' });
      res.end(OK_PNG);
      return;
    }
    // Everything else 404s on purpose: `/media/does-not-exist.png` is the
    // missing-asset fixture.
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

/** "worst 340px in the 1280x720 design" → 340 */
function escapedDesignPixels(ev) {
  const defect = ev.defects.find((d) => d.kind === 'content-outside-viewport');
  if (!defect) return null;
  const m = /worst (\d+)px/.exec(defect.detail);
  return m ? Number(m[1]) : null;
}

function summarise(ev) {
  return {
    slideId: ev.slideId,
    available: ev.available,
    laidOut: ev.laidOut,
    width: Math.round(ev.width),
    height: Math.round(ev.height),
    aspectRatio: Number(ev.aspectRatio.toFixed(3)),
    aspectOk: ev.aspectOk,
    authoring: ev.authoring,
    hasMeaningfulContent: ev.hasMeaningfulContent,
    hasVisibleBackground: ev.hasVisibleBackground,
    content: ev.content,
    assets: ev.assets,
    animation: ev.animation,
    defects: ev.defects,
    ok: ev.ok,
  };
}

/**
 * Phase 7 end-to-end regression over a representative generated deck.
 *
 * Order matters and is asserted, not assumed:
 *   1. every slide is inspected at version 1 and must pass;
 *   2. a real revision (real ops through `runPipeline`) overflows one slide →
 *      the verdict must go stale, then the re-inspection must flag it;
 *   3. the bounded repair loop fixes it → stale → re-inspect → verified;
 *   4. a second revision cannot be fixed by a rename-only "repair" → after the
 *      loop bound the slide is still flagged and is NOT reported as repaired;
 *   5. a third revision is never re-inspected → it stays `stale_modified`.
 *
 * The browser measures; `VisionLedger` + `runVisionRepairLoop` are the app's own
 * modules, imported from the same source tree.
 */
async function runRealDeckRegression(page, realdeck) {
  const {
    buildRealisticDeck, REAL_REQUEST, REAL_SLIDES,
    VisionLedger, runVisionRepairLoop,
    analyzeVisualQuality, resolveVisualCritic,
    buildRenderVerification, renderVerificationViolations,
    moveElementOps, renameOnlyOps, revise, slideOutline,
  } = realdeck;

  const built = buildRealisticDeck();
  const initialDeck = JSON.parse(JSON.stringify(built.deck));
  let deck = JSON.parse(JSON.stringify(built.deck));

  const roles = {};
  roles[built.slideIds.title] = 'title';
  roles[built.slideIds.agenda] = 'section';
  roles[built.slideIds.closing] = 'closing';

  const ledger = new VisionLedger({ slideIds: built.order, version: 1, roles });
  const evidenceById = new Map();
  const screenshots = {};

  console.log(`\n── real generated deck (${built.order.length} slides, desktop) ──`);
  console.log(`  request: ${REAL_REQUEST}`);

  const inspectAt = async (doc, slideId, version) => {
    const result = await page.evaluate(
      ({ deckJson, id, v }) => window.__R1_RENDER_HARNESS__.inspectSlide(deckJson, id, v),
      { deckJson: doc, id: slideId, v: version },
    );
    evidenceById.set(slideId, result.evidence);
    return result.evidence;
  };

  const shot = async (doc, slideId, file) => {
    await page.evaluate(
      ({ deckJson, id }) => window.__R1_RENDER_HARNESS__.mount(deckJson, id),
      { deckJson: doc, id: slideId },
    );
    const target = path.join(outDir, file);
    await page.locator('#r1-harness-root').screenshot({ path: target });
    screenshots[file] = path.relative(rootDir, target).replace(/\\/g, '/');
    return screenshots[file];
  };

  const record = (slideId, evidence, version) => ledger.record(slideId, {
    version,
    ok: evidence.ok,
    available: evidence.available,
    settled: evidence.animation.settled,
    defects: evidence.defects,
  });

  // ── 1. initial inspection ─────────────────────────────────────────────────
  for (let i = 0; i < REAL_SLIDES.length; i += 1) {
    const meta = REAL_SLIDES[i];
    const slideId = built.slideIds[meta.key];
    const evidence = await inspectAt(deck, slideId, 1);
    record(slideId, evidence, 1);
    if (!evidence.ok) {
      fail(`realdeck initial ${meta.key}: flagged (${evidence.defects.map((d) => d.kind).join(', ')})`);
    }
    const file = `realdeck-${String(i + 1).padStart(2, '0')}-${meta.key}.png`;
    await shot(deck, slideId, file);
  }

  // ── in-app capture: the real client path, not a Playwright screenshot ─────
  // `page.screenshot` proves the harness page drew; only this proves the app's
  // own capture module can turn the mounted DOM into a 1280×720 PNG.
  const captureEvidence = await page.evaluate(() => window.__R1_RENDER_HARNESS__.capture());
  if (!captureEvidence.available) {
    fail(`capture: unavailable (${captureEvidence.reason}) — ${captureEvidence.detail ?? 'no detail'}`);
  } else {
    if (!captureEvidence.hasPngDataUrl) fail('capture: no PNG data URL was produced');
    if (captureEvidence.width !== 1280 || captureEvidence.height !== 720) {
      fail(`capture: ${captureEvidence.width}×${captureEvidence.height}, expected 1280×720`);
    }
    if (captureEvidence.fidelity !== 'exact') {
      fail(`capture: fidelity is ${captureEvidence.fidelity} (a web font could not be embedded)`);
    }
    if (!captureEvidence.bytes || captureEvidence.bytes < 1000) {
      fail(`capture: PNG is only ${captureEvidence.bytes ?? 0} bytes`);
    }
    if (!captureEvidence.settle.settled) fail('capture: the stage had not settled');
    for (const warning of captureEvidence.warnings) notes.push(`capture: ${warning}`);
    if (!failures.some((f) => f.startsWith('capture:'))) {
      pass(`capture: real client PNG ${captureEvidence.width}×${captureEvidence.height}, ${captureEvidence.bytes} bytes, fidelity ${captureEvidence.fidelity}`);
    }
  }

  // ── chart fits an off-aspect box (the clipping regression) ────────────────
  const chart = await page.evaluate(() => window.__R1_RENDER_HARNESS__.chartFit());
  if (!chart.found) fail('chart fit: the SVG did not render');
  else {
    if (chart.widthAttr !== '100%' || chart.heightAttr !== '100%') fail('chart fit: SVG does not fill its box');
    if (chart.preserveAspectRatio !== 'xMidYMid meet') {
      fail(`chart fit: preserveAspectRatio is ${chart.preserveAspectRatio}`);
    }
    if (chart.svgHeight > chart.boxHeight + 1) {
      fail(`chart fit: SVG is ${chart.svgHeight}px tall in a ${chart.boxHeight}px box`);
    }
    if (chart.overflowBottom > 1) fail(`chart fit: axis labels overflow the box by ${chart.overflowBottom}px`);
    if (chart.overflowRight > 1) fail(`chart fit: labels overflow horizontally by ${chart.overflowRight}px`);
    if (!failures.some((f) => f.startsWith('chart fit:'))) {
      pass(`chart fit: 560×200 box holds all ${chart.labels} labels (no clipping)`);
    }
  }

  const initial = ledger.finalize();
  const b = initial.vision.budget;
  if (b.N !== 10 || b.initial !== 10 || b.reinspect !== 5 || b.total !== 15) {
    fail(`realdeck budget: N/initial/reinspect/total = ${b.N}/${b.initial}/${b.reinspect}/${b.total}, expected 10/10/5/15`);
  }
  if (b.initialUsed !== 10 || b.reinspectUsed !== 0 || b.remaining !== 5) {
    fail(`realdeck budget: used initial/reinspect/remaining = ${b.initialUsed}/${b.reinspectUsed}/${b.remaining}, expected 10/0/5`);
  }
  if (initial.vision.verifiedIds.length !== 10) fail(`realdeck initial: ${initial.vision.verifiedIds.length}/10 slides verified`);
  if (!initial.verification.complete) fail('realdeck initial: verification.complete is false on a clean deck');
  if (!initial.quality.pass) fail(`realdeck initial: clean deck did not pass — ${initial.quality.reasons.join('; ')}`);
  if (initial.vision.skippedIds.length > 0) fail('realdeck initial: slides were skipped');
  if (renderVerificationViolations(initial.vision, initial.verification, initial.quality).length > 0) {
    fail('realdeck initial: report is internally inconsistent');
  }

  // The evidence→report adapter must agree with the ledger it delegates to.
  const adapterInitial = buildRenderVerification({
    evidence: [...evidenceById.values()],
    slideIds: built.order,
    version: 1,
  });
  if (!adapterInitial) {
    fail('realdeck initial: buildRenderVerification returned null for measured evidence');
  } else if (adapterInitial.quality.pass !== initial.quality.pass
    || adapterInitial.verification.complete !== initial.verification.complete
    || adapterInitial.vision.verifiedIds.length !== initial.vision.verifiedIds.length) {
    fail('realdeck initial: the render-verification adapter disagrees with the ledger');
  } else {
    pass(`realdeck initial: 10/10 verified, pass, budget 10+5 = 15, adapter agrees`);
  }

  // ── deterministic composition analysis of the clean deck ─────────────────
  const initialEvidence = new Map(
    [...evidenceById].filter(([id]) => ledger.versionOf(id) === 1),
  );
  const cleanQuality = analyzeVisualQuality(initialDeck, initialEvidence);
  if (cleanQuality.aestheticScore !== null) fail('realdeck: visual analysis invented an aesthetic score');
  if (cleanQuality.visualVerdict !== 'not-assessed') fail(`realdeck: visual verdict is "${cleanQuality.visualVerdict}"`);
  if (cleanQuality.notAssessable.length < 6) fail('realdeck: visual analysis did not declare its blind spots');
  if (cleanQuality.findings.length > 0) {
    fail(`realdeck: clean deck produced composition findings — ${cleanQuality.findings.map((f) => `${f.kind}@${f.scope}`).join(', ')}`);
  } else {
    pass(`realdeck visual composition: 0 deterministic findings, no score, ${cleanQuality.notAssessable.length} aspects declared not assessable`);
  }

  // ── 2. a revision pushes a text block past the right edge ────────────────
  const contextId = built.slideIds.context;
  const contextBody = built.elementIds.context[1];
  deck = revise(deck, moveElementOps(contextId, contextBody, 864, 208));
  ledger.markModified(contextId, 2);
  if (ledger.stateOf(contextId) !== 'stale_modified') {
    fail(`realdeck: a change left the verdict at ${ledger.stateOf(contextId)} instead of stale_modified`);
  }
  const overflowEvidence = await inspectAt(deck, contextId, 2);
  record(contextId, overflowEvidence, 2);
  const overflowKinds = overflowEvidence.defects.map((d) => d.kind);
  if (!overflowKinds.includes('content-outside-viewport')) {
    fail(`realdeck context revision: expected content-outside-viewport, got [${overflowKinds.join(', ') || 'none'}]`);
  }
  if (ledger.stateOf(contextId) !== 'flagged') fail(`realdeck context revision: state is ${ledger.stateOf(contextId)}`);
  await shot(deck, contextId, 'realdeck-repair-before-context.png');

  // ── 3. targeted repair → re-render → re-inspect → verified ────────────────
  const statesDuringRepair = [];
  const repair = await runVisionRepairLoop({
    ledger,
    repair: async (request) => {
      if (request.slideId !== contextId) return null;
      const ops = moveElementOps(contextId, contextBody, 96, 208);
      deck = revise(deck, ops);
      return { operations: ops, version: 3 };
    },
    inspect: async (slideId, version) => {
      // This is the invariant under test: the repair must be measured on a
      // slide that is ALREADY stale, never on the previous `verified` state.
      statesDuringRepair.push(ledger.stateOf(slideId));
      const evidence = await inspectAt(deck, slideId, version);
      return {
        version,
        ok: evidence.ok,
        available: evidence.available,
        settled: evidence.animation.settled,
        defects: evidence.defects,
      };
    },
  });

  if (statesDuringRepair.length !== 1 || statesDuringRepair[0] !== 'stale_modified') {
    fail(`realdeck repair: re-inspection happened at [${statesDuringRepair.join(', ')}], expected one stale_modified`);
  }
  if (repair.repaired.length !== 1 || repair.repaired[0] !== contextId) {
    fail(`realdeck repair: repaired = [${repair.repaired.join(', ')}], expected the context slide`);
  }
  if (ledger.stateOf(contextId) !== 'verified') fail(`realdeck repair: state is ${ledger.stateOf(contextId)} after the fix`);
  if (ledger.repairIterations(contextId) !== 1) fail(`realdeck repair: ${ledger.repairIterations(contextId)} iterations, expected 1`);
  if (ledger.usedReinspect !== 2) fail(`realdeck repair: ${ledger.usedReinspect} reinspections used, expected 2`);
  await shot(deck, contextId, 'realdeck-repair-after-context.png');
  pass(`realdeck repair: stale → flagged → repaired → verified (1 attempt, 2 reinspections, defect targeted at one slide)`);

  // ── 4. a repair that does not fix the defect must not count ───────────────
  const risksId = built.slideIds.risks;
  const risksNote = built.elementIds.risks[2];
  deck = revise(deck, moveElementOps(risksId, risksNote, 880, 464));
  ledger.markModified(risksId, 2);
  const quoteEvidence = await inspectAt(deck, risksId, 2);
  record(risksId, quoteEvidence, 2);
  if (ledger.stateOf(risksId) !== 'flagged') fail(`realdeck risks revision: state is ${ledger.stateOf(risksId)}`);
  await shot(deck, risksId, 'realdeck-unresolved-risks.png');

  let renameAttempts = 0;
  const unfixable = await runVisionRepairLoop({
    ledger,
    repair: async (request) => {
      if (request.slideId !== risksId) return null;
      renameAttempts += 1;
      const ops = renameOnlyOps(risksId, `Open risks (attempt ${renameAttempts})`);
      deck = revise(deck, ops);
      return { operations: ops, version: 2 + renameAttempts };
    },
    inspect: async (slideId, version) => {
      const evidence = await inspectAt(deck, slideId, version);
      return {
        version,
        ok: evidence.ok,
        available: evidence.available,
        settled: evidence.animation.settled,
        defects: evidence.defects,
      };
    },
  });

  if (renameAttempts !== 2) fail(`realdeck unfixable: ${renameAttempts} repair attempts, expected the 2-iteration bound`);
  if (unfixable.repaired.length !== 0) fail(`realdeck unfixable: reported [${unfixable.repaired.join(', ')}] as repaired`);
  if (!unfixable.unresolved.includes(risksId)) fail('realdeck unfixable: the still-broken slide is not listed as unresolved');
  if (ledger.stateOf(risksId) !== 'flagged') fail(`realdeck unfixable: final state is ${ledger.stateOf(risksId)}, not flagged`);
  if (ledger.repairIterations(risksId) !== 2) fail(`realdeck unfixable: ${ledger.repairIterations(risksId)} iterations recorded`);
  if (!ledger.isFinal(risksId)) fail('realdeck unfixable: the slide has no final-version verdict');
  pass(`realdeck unfixable: 2 no-op repairs re-inspected, still flagged, never reported as repaired`);

  // ── 5. a change after inspection with no reinspection left ────────────────
  const closingId = built.slideIds.closing;
  const closingList = built.elementIds.closing[1];
  deck = revise(deck, moveElementOps(closingId, closingList, 640, 304));
  ledger.markModified(closingId, 2);
  if (ledger.stateOf(closingId) !== 'stale_modified') {
    fail(`realdeck stale: a post-inspection change left ${ledger.stateOf(closingId)}`);
  }
  if (ledger.isFinal(closingId)) fail('realdeck stale: a slide changed after inspection still counts as final');
  await shot(deck, closingId, 'realdeck-stale-closing.png');

  // ── 6. final report ──────────────────────────────────────────────────────
  const final = ledger.finalize();
  const fb = final.vision.budget;
  if (fb.initialUsed !== 10 || fb.reinspectUsed !== 5 || fb.remaining !== 0) {
    fail(`realdeck final budget: initialUsed/reinspectUsed/remaining = ${fb.initialUsed}/${fb.reinspectUsed}/${fb.remaining}, expected 10/5/0`);
  }
  if (final.vision.verifiedIds.length !== 8) {
    fail(`realdeck final: ${final.vision.verifiedIds.length} verified, expected 8`);
  }
  const expectedUnverified = [risksId, closingId].sort().join(',');
  const actualUnverified = [...final.vision.unverifiedIds].sort().join(',');
  if (actualUnverified !== expectedUnverified) {
    fail(`realdeck final: unverified = [${actualUnverified}], expected [${expectedUnverified}]`);
  }
  if (final.vision.slide[risksId]?.state !== 'flagged') fail('realdeck final: the unfixable slide is not stored as flagged');
  if (final.vision.slide[closingId]?.state !== 'stale_modified') fail('realdeck final: the never-reinspected slide is not stored as stale_modified');
  if (final.verification.complete) fail('realdeck final: verification claims to be complete with a stale slide');
  if (final.quality.pass) fail('realdeck final: quality.pass is true with a flagged and a stale slide');
  if (final.quality.minSlideScore !== null) fail('realdeck final: an invented score leaked in');
  if (final.quality.tier1Failures.length !== 1 || final.quality.tier1Failures[0] !== risksId) {
    fail(`realdeck final: tier1Failures = [${final.quality.tier1Failures.join(', ')}], expected the risks slide`);
  }
  const finalViolations = renderVerificationViolations(final.vision, final.verification, final.quality);
  if (finalViolations.length > 0) fail(`realdeck final: inconsistent report — ${finalViolations.join('; ')}`);
  else pass(`realdeck final: 8 verified, 1 flagged, 1 stale_modified — no pass, no inconsistency`);

  // Composition analysis on the final deck, using ONLY rendered evidence whose
  // version still matches the slide (stale evidence is worse than none).
  const currentEvidence = new Map(
    [...evidenceById].filter(([id, ev]) => ev.slideVersion === ledger.versionOf(id)),
  );
  const finalQuality = analyzeVisualQuality(deck, currentEvidence);
  const outside = finalQuality.findings.filter((f) => f.kind === 'element-outside-slide');
  if (outside.length < 2) {
    fail(`realdeck final composition: ${outside.length} element-outside-slide findings, expected at least 2`);
  }
  if (currentEvidence.has(closingId)) {
    fail('realdeck final composition: stale rendered evidence was used for the modified closing slide');
  }
  if (finalQuality.aestheticScore !== null) fail('realdeck final composition: an aesthetic score appeared');
  if (/"aestheticScore"\s*:\s*-?\d/.test(JSON.stringify(finalQuality))) {
    fail('realdeck final composition: a numeric aesthetic score is present in the payload');
  }
  if (finalQuality.slides.find((s) => s.slideId === closingId)?.rendered !== null) {
    fail('realdeck final composition: the stale slide claims rendered evidence');
  }

  // ── 7. is a real image critic available here? ────────────────────────────
  const critic = resolveVisualCritic({ client: null, connection: null, model: null, modelSupportsVision: false });
  if (critic.available) fail('realdeck: a visual critic claimed availability with no provider connection');
  else pass(`realdeck visual critic: unavailable — ${critic.reason} (no aesthetic verdict is claimed)`);

  return {
    request: REAL_REQUEST,
    slideCount: built.order.length,
    capture: captureEvidence,
    chartFit: chart,
    slides: REAL_SLIDES.map((s) => ({
      key: s.key,
      name: s.name,
      id: built.slideIds[s.key],
      outline: slideOutline(deck, built.slideIds[s.key]),
      finalState: final.finalStates[built.slideIds[s.key]],
    })),
    initial: {
      vision: initial.vision,
      verification: initial.verification,
      quality: initial.quality,
    },
    repair: {
      slideId: contextId,
      attempted: repair.attempted,
      repaired: repair.repaired,
      unresolved: repair.unresolved,
      statesDuringRepair,
      notes: repair.notes,
    },
    unfixable: {
      slideId: risksId,
      attempts: renameAttempts,
      repaired: unfixable.repaired,
      unresolved: unfixable.unresolved,
      notes: unfixable.notes,
    },
    stale: { slideId: closingId, state: final.vision.slide[closingId]?.state ?? null },
    final: {
      vision: final.vision,
      verification: final.verification,
      quality: final.quality,
      claim: final.claim,
      finalStates: final.finalStates,
      violations: finalViolations,
    },
    visualQuality: {
      clean: cleanQuality,
      final: finalQuality,
      evidenceVersionsMatched: currentEvidence.size,
    },
    visualCritic: critic,
    screenshots,
  };
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const { fixtures, realdeck, harnessSource } = await bundle();
  const { buildDeck, SCENARIOS } = fixtures;
  const built = buildDeck();
  const deck = JSON.parse(JSON.stringify(built.deck));
  const { slideIds } = built;

  console.log(`Fixture deck: ${deck.slides.length} slides built by runPipeline`);
  for (const s of SCENARIOS) {
    console.log(`  · ${s.key.padEnd(11)} ${s.name.padEnd(20)} expect ${s.expect}`);
  }

  const { server, port } = await startServer(harnessSource);
  const baseUrl = `http://127.0.0.1:${port}/`;
  const executablePath = chromiumExecutable();
  console.log(`Chromium: ${executablePath ?? '(playwright default)'}`);
  const browser = await chromium.launch({
    headless: true,
    executablePath,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const report = {
    generatedAt: new Date().toISOString(),
    browser: `Chromium ${browser.version()}`,
    baseUrl,
    deckSlides: deck.slides.map((s) => ({ id: s.id, name: s.name, hasSource: Boolean(s.source) })),
    scenarios: SCENARIOS,
    viewports: [],
    quality: {},
    realdeck: null,
    failures: [],
    notes: [],
  };

  try {
    for (const viewport of VIEWPORTS) {
      console.log(`\n── ${viewport.key} (${viewport.width}×${viewport.height}) ──`);
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        deviceScaleFactor: 1,
      });
      const page = await context.newPage();
      const pageErrors = [];
      page.on('pageerror', (e) => pageErrors.push(e.message));
      page.on('console', (m) => {
        if (m.type() !== 'error') return;
        const url = m.location()?.url ?? '';
        // The missing-asset slide requests a 404 on purpose; Chromium logs it.
        if (/does-not-exist\.png|favicon\.ico/.test(url)) return;
        pageErrors.push(`console: ${m.text()}${url ? ` (${url})` : ''}`);
      });

      await page.goto(baseUrl, { waitUntil: 'load' });
      await page.addScriptTag({ content: harnessSource });

      const results = [];
      const evidenceById = new Map();
      let overflowDesignPx = null;

      for (const scenario of SCENARIOS) {
        const slideId = slideIds[scenario.key];

        if (scenario.key === 'hero') {
          // Early frame first: mount without waiting, measure immediately. This
          // is the frame a naive verifier would judge — and it must NOT read as
          // a pass, because the reveal has not finished and the scene is opaque
          // only at its end state.
          const mounted = await page.evaluate(
            async ({ deckJson, id }) => window.__R1_RENDER_HARNESS__.mount(
              deckJson, id, { waitForFonts: false, waitForImages: false },
            ),
            { deckJson: deck, id: slideId },
          );
          const early = await page.evaluate(() => window.__R1_RENDER_HARNESS__.inspectNow());
          const earlyKinds = early.defects.map((d) => d.kind);
          if (mounted.renderedSlideId !== slideId) {
            fail(`${viewport.key} hero: mounted slide id ${mounted.renderedSlideId} !== ${slideId}`);
          }
          if (earlyKinds.length === 0) {
            fail(`${viewport.key} hero: the early frame passed inspection — the reveal was not measured mid-flight`);
          } else {
            pass(`${viewport.key} hero early frame rejected (${earlyKinds.join(', ')}), opacity-driven content not counted as settled`);
          }
          if (!earlyKinds.includes('animation-incomplete')) {
            fail(`${viewport.key} hero: early frame did not report animation-incomplete`);
          }
          results.push({
            viewport: viewport.key,
            key: 'hero@early',
            expectation: 'rejected',
            defects: early.defects,
            evidence: summarise(early),
            screenshot: null,
          });
        } else {
          const mounted = await page.evaluate(
            async ({ deckJson, id }) => window.__R1_RENDER_HARNESS__.mount(deckJson, id),
            { deckJson: deck, id: slideId },
          );
          if (mounted.renderedSlideId !== slideId) {
            fail(`${viewport.key} ${scenario.key}: mounted slide id ${mounted.renderedSlideId} !== ${slideId}`);
          }
          if (mounted.stageCount !== 1) {
            fail(`${viewport.key} ${scenario.key}: ${mounted.stageCount} slide stages mounted at once`);
          }
        }

        const measured = await page.evaluate(() => window.__R1_RENDER_HARNESS__.inspect());
        const ev = measured.evidence;
        evidenceById.set(scenario.key, ev);

        if (ev.slideId !== slideId) fail(`${viewport.key} ${scenario.key}: evidence is for ${ev.slideId}`);
        if (!ev.available || !ev.laidOut) fail(`${viewport.key} ${scenario.key}: no laid-out evidence`);
        if (!ev.animation.settled) fail(`${viewport.key} ${scenario.key}: animation did not settle (${ev.animation.status})`);

        const kinds = ev.defects.map((d) => d.kind);
        if (scenario.expect === 'ok') {
          if (kinds.length > 0) fail(`${viewport.key} ${scenario.key}: valid slide rejected (${kinds.join(', ')}): ${measured.defects.join(' | ')}`);
          else pass(`${viewport.key} ${scenario.key} verified (${ev.authoring}, ${ev.width.toFixed(1)}×${ev.height.toFixed(1)})`);
        } else if (!kinds.includes(scenario.expect)) {
          fail(`${viewport.key} ${scenario.key}: expected ${scenario.expect}, got [${kinds.join(', ') || 'none'}]`);
        } else {
          pass(`${viewport.key} ${scenario.key} flagged ${scenario.expect}`);
        }

        if (scenario.key === 'missing') {
          if (!ev.assets.failed.some((src) => src.includes('does-not-exist'))) {
            fail(`${viewport.key} missing: no failed asset recorded (${JSON.stringify(ev.assets)})`);
          }
          if (ev.assets.pending.length > 0) fail(`${viewport.key} missing: asset still pending, not a definitive failure`);
        }
        if (scenario.key === 'overflow') {
          const px = escapedDesignPixels(ev);
          if (px === null) fail(`${viewport.key} overflow: no design-pixel escape reported`);
          else if (overflowDesignPx === null) overflowDesignPx = px;
          else if (Math.abs(px - overflowDesignPx) > 12) {
            fail(`${viewport.key} overflow: escape measured ${px}px vs ${overflowDesignPx}px at another viewport — the design-pixel normalisation is viewport-dependent`);
          } else pass(`${viewport.key} overflow measured ${px}px in 1280×720 design units (viewport-independent)`);
        }
        if (scenario.key === 'empty') {
          if (ev.hasMeaningfulContent) fail(`${viewport.key} empty: reported content on a blank slide`);
          if (ev.hasVisibleBackground) fail(`${viewport.key} empty: reported a visible background on a white slide`);
        }
        if (scenario.key === 'theme') {
          if (!ev.hasVisibleBackground) fail(`${viewport.key} theme: theme background not recognised`);
          if (ev.hasMeaningfulContent) fail(`${viewport.key} theme: expected no content on the theme-only slide`);
        }
        if (scenario.key === 'hero') {
          if (ev.content.characters < 20) fail(`${viewport.key} hero: settled authored scene has ${ev.content.characters} characters`);
          if (ev.authoring !== 'source') fail(`${viewport.key} hero: authoring classified as ${ev.authoring}, expected source`);
        }
        if (scenario.key === 'structured' && ev.authoring !== 'structured') {
          fail(`${viewport.key} structured: authoring classified as ${ev.authoring}`);
        }

        const screenshot = path.join(outDir, `${viewport.key}-${scenario.key}.png`);
        await page.locator('#r1-harness-root').screenshot({ path: screenshot });

        results.push({
          viewport: viewport.key,
          key: scenario.key,
          expectation: scenario.expect,
          defects: ev.defects,
          evidence: summarise(ev),
          screenshot: path.relative(rootDir, screenshot).replace(/\\/g, '/'),
        });
      }

      // ── The phone generator's own preview component, in a real phone viewport ──
      if (viewport.key === 'mobile') {
        for (const key of ['hero', 'structured']) {
          const mobile = await page.evaluate(
            async ({ deckJson, id }) => window.__R1_RENDER_HARNESS__.mountMobile(deckJson, id),
            { deckJson: deck, id: slideIds[key] },
          );
          const ev = mobile.evidence;
          if (!ev) {
            fail(`mobile ${key}: DeckSlidePreview never produced rendered evidence`);
          } else {
            if (ev.slideId !== slideIds[key]) fail(`mobile ${key}: phone evidence is for ${ev.slideId}`);
            if (!ev.available || !ev.animation.settled) fail(`mobile ${key}: phone evidence is not settled/laid out`);
            if (!ev.ok) {
              fail(`mobile ${key}: phone preview flagged a valid slide (${ev.defects.map((d) => d.kind).join(', ')})`);
            } else {
              pass(`mobile ${key}: DeckSlidePreview settled in ${mobile.waitedMs}ms — ${ev.content.characters} chars, ${ev.authoring}, available`);
            }
          }
          const shot = path.join(outDir, `mobile-phone-preview-${key}.png`);
          await page.locator('#r1-harness-root').screenshot({ path: shot });
          results.push({
            viewport: 'mobile',
            key: `phone-preview:${key}`,
            expectation: 'ok',
            defects: ev ? ev.defects : [{ kind: 'missing-slide', detail: 'no evidence from DeckSlidePreview' }],
            evidence: ev ? summarise(ev) : null,
            screenshot: path.relative(rootDir, shot).replace(/\\/g, '/'),
          });
        }
      }

      // ── QualityReport: the whole deck, then a clean subset ──
      const quality = await page.evaluate(
        ({ evidence, ids }) => {
          const harness = window.__R1_RENDER_HARNESS__;
          const all = harness.verify(evidence, ids.deck);
          const cleanKeys = ['opening', 'hero', 'structured', 'theme', 'multi-a', 'multi-b'];
          const clean = harness.verify(
            evidence.filter((e) => cleanKeys.some((k) => e.slideId === ids.byKey[k])),
            cleanKeys.map((k) => ids.byKey[k]),
          );
          return { all, clean };
        },
        {
          evidence: Array.from(evidenceById.values()),
          ids: { deck: built.order, byKey: slideIds },
        },
      );

      if (!quality.all) {
        fail(`${viewport.key}: no QualityReport produced from real evidence`);
      } else {
        const { vision, verification, quality: gate, violations } = quality.all;
        report.quality[viewport.key] = { all: quality.all, clean: quality.clean };
        if (violations.length > 0) fail(`${viewport.key}: report inconsistencies — ${violations.join('; ')}`);
        if (!verification.complete) fail(`${viewport.key}: verification.complete is false although every slide was measured`);
        if (vision.budget.total !== vision.budget.initial + vision.budget.reinspect) fail(`${viewport.key}: budget arithmetic broken`);
        if (verification.coverage !== vision.verifiedIds.length / vision.budget.N) {
          fail(`${viewport.key}: coverage ${verification.coverage} does not match verified/total`);
        }
        if (gate.pass) fail(`${viewport.key}: a deck with a blank, an overflow, a clipped slide and a 404 asset passed`);
        if (gate.minSlideScore !== null) fail(`${viewport.key}: an invented score leaked into the report`);

        const flagged = [...vision.unverifiedIds].sort().join(',');
        const expectedFlagged = ['clipped', 'empty', 'missing', 'overflow'].map((k) => slideIds[k]).sort().join(',');
        if (flagged !== expectedFlagged) fail(`${viewport.key}: flagged ${flagged} !== expected ${expectedFlagged}`);
        else pass(`${viewport.key} deck report flags exactly the four broken slides, passes none of them`);
        if (gate.tier1Failures.length !== 4) fail(`${viewport.key}: tier1Failures has ${gate.tier1Failures.length} entries`);

        if (!quality.clean) fail(`${viewport.key}: clean subset produced no report`);
        else {
          const { verification: cleanVerification, quality: cleanGate, violations: cleanViolations } = quality.clean;
          if (cleanViolations.length > 0) fail(`${viewport.key}: clean subset inconsistencies — ${cleanViolations.join('; ')}`);
          if (!cleanVerification.complete) fail(`${viewport.key}: clean subset is incomplete`);
          if (!cleanGate.pass) fail(`${viewport.key}: valid slides were rejected — ${cleanGate.reasons.join('; ')}`);
          if (cleanGate.minSlideScore !== null) fail(`${viewport.key}: clean subset invented a score`);
          if (cleanViolations.length === 0 && cleanGate.pass) pass(`${viewport.key} clean subset: 6/6 verified, pass, no invented score`);
        }
        if (quality.all.vision.verifiedIds.length !== 6) {
          fail(`${viewport.key}: ${quality.all.vision.verifiedIds.length} verified, expected 6`);
        }
        if (quality.all.vision.skippedIds.length !== 0) fail(`${viewport.key}: slides were skipped`);
      }

      // ── Realistic generated deck: the full Phase 7 loop, once, at design size ──
      if (viewport.key === 'desktop') {
        report.realdeck = await runRealDeckRegression(page, realdeck);
      }

      if (pageErrors.length > 0) {
        for (const e of pageErrors) fail(`${viewport.key} page error: ${e}`);
      } else {
        pass(`${viewport.key} no page or console errors`);
      }

      report.viewports.push({ ...viewport, results });
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }

  report.failures = failures;
  report.notes = notes;
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));

  console.log('\n── summary ──');
  console.log(`Screenshots + report: ${path.relative(rootDir, outDir)}`);
  if (failures.length > 0) {
    console.error(`\n${failures.length} failure(s):`);
    for (const f of failures) console.error(`  · ${f}`);
    process.exitCode = 1;
    return;
  }
  console.log('All rendered-verification checks passed at desktop, tablet and mobile viewports.');
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
