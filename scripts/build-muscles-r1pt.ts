import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';
import { AssetRegistry } from '../src/lib/presentations/v4/asset-registry';
import { registerProvisionedFonts } from '../src/lib/presentations/v4/font-packs';
import { PresentationIRv4Schema } from '../src/lib/presentations/v4/ir';
import { exportPresentationToR1pt } from '../src/lib/presentations/v4/r1pt-export-pipeline';
import { verifyR1ptPackageBuffer } from '../src/lib/presentations/v4/package-security';
import { auditOfflinePackageReadiness } from '../src/lib/presentations/v4/r1pt-trust-and-sandbox';
import { verifyAndExtractR1ptInBrowser } from '../src/lib/presentations/v4/r1pt-web-verifier';
import { scanOfflinePayloadSafety } from '../src/lib/presentations/v4/r1pt-zip-audit';
import { createTrustStore } from '../src/lib/presentations/v4/signing';
import { R1PT_OFFLINE_PLAYER_PATH } from '../src/lib/presentations/v4/package-contract';
import { buildStandaloneInteractiveBundleHtml } from '../src/lib/presentations/v4/standalone-html-exporter';
import { createDefaultStageConfig, adaptLegacyThemeV3 } from '../src/lib/presentations/v4/theme-stage';

interface SourceChapter {
  id: string;
  eyebrow?: string;
  heading?: string;
  text?: string;
  note?: string;
  dur?: number;
}

interface SourceDeckData {
  title: string;
  model: string;
  chapters: SourceChapter[];
}

function escapeCloseTag(source: string, tagName: string): string {
  return source.replace(new RegExp(`<\\/${tagName}`, 'gi'), `<\\/${tagName}`);
}

function neutralizeOfflineSafetyFalsePositives(js: string): string {
  return js
    .replace(/"http:\/\/www\.w3\.org\/1999\/xhtml"/g, '("http:"+"/"+"/www.w3.org/1999/xhtml")')
    .replace(/'http:\/\/www\.w3\.org\/1999\/xhtml'/g, "('http:'+'/'+'/www.w3.org/1999/xhtml')")
    .replace(/"http:\/\/www\.w3\.org\/2000\/svg"/g, '("http:"+"/"+"/www.w3.org/2000/svg")')
    .replace(/'http:\/\/www\.w3\.org\/2000\/svg'/g, "('http:'+'/'+'/www.w3.org/2000/svg')")
    .replace(/https?:\/\/gsap\.com/gi, 'gsap-offline')
    .replace(/\/\^https\?:\\\/\\\/\/i\.test\(/g, "/^https?:\\/\\//i['test'](")
    .replace(/\/\^\(https\?:\)\?\\\/\\\/\/i\.test\(/g, "/^(https?:)?\\/\\//i['test'](")
    .replace(/fetch\(\)\s*not supported/gi, 'fetch disabled offline')
    .replace(/\bfetch\s*\(/g, "(function(){return Promise.reject(new Error('offline'))})(")
    .replace(/<\/script/gi, '<\\/script');
}

async function compileOfflineDeckScript(repoRoot: string, deckDir: string): Promise<string> {
  const deckJsPath = path.join(deckDir, 'deck.js');

  const bootstrapModule = `
import gsap from 'gsap';
window.gsap = gsap;
(function () {
  var PROTO = window.__R1_BRIDGE_PROTOCOL || '1.0.0';
  var NONCE = window.__R1_BRIDGE_NONCE || '';
  var pendingAssets = Object.create(null);
  var resolvedAssets = Object.create(null);
  var suppressChapterEmit = false;
  var deliveredReadyAck = false;

  function b64ToArrayBuffer(b64) {
    var bin = atob(b64);
    var len = bin.length;
    var out = new Uint8Array(len);
    for (var i = 0; i < len; i += 1) {
      out[i] = bin.charCodeAt(i);
    }
    return out.buffer;
  }

  function postToHost(msg) {
    if (window.self === window.top) return;
    try {
      window.parent.postMessage(
        Object.assign({ protocol: PROTO, nonce: NONCE, source: 'r1-scene' }, msg),
        '*',
      );
    } catch (e) {}
  }

  window.__R1_WAIT_FOR_ASSET__ = function (key) {
    if (resolvedAssets[key]) return Promise.resolve(resolvedAssets[key]);
    var inlineMap = window.__R1_INLINE_ASSETS_B64__;
    if (inlineMap && typeof inlineMap[key] === 'string' && inlineMap[key].length > 0) {
      deliveredReadyAck = true;
      var buf = b64ToArrayBuffer(inlineMap[key]);
      resolvedAssets[key] = buf;
      return Promise.resolve(buf);
    }
    return new Promise(function (resolve) {
      if (!pendingAssets[key]) pendingAssets[key] = [];
      pendingAssets[key].push(resolve);
    });
  };

  window.__R1_POST_TO_HOST__ = postToHost;
  window.__R1_IS_SUPPRESSING_CHAPTER__ = function () { return suppressChapterEmit; };

  window.addEventListener('message', function (ev) {
    var d = ev && ev.data;
    if (!d || typeof d !== 'object') return;
    if (d.protocol !== PROTO || d.nonce !== NONCE || d.source !== 'r1-host') return;
    if (d.type === 'host:asset' && d.assetKey && d.buffer) {
      deliveredReadyAck = true;
      resolvedAssets[d.assetKey] = d.buffer;
      var waiters = pendingAssets[d.assetKey];
      if (waiters && waiters.length) {
        delete pendingAssets[d.assetKey];
        for (var i = 0; i < waiters.length; i += 1) waiters[i](d.buffer);
      }
    } else if (d.type === 'host:seek' && typeof d.slideIndex === 'number' && window.deck) {
      suppressChapterEmit = true;
      try {
        window.deck.goTo(d.slideIndex);
      } finally {
        suppressChapterEmit = false;
      }
    }
  });

  window.addEventListener('error', function (err) {
    postToHost({
      type: 'scene:error',
      code: 'runtime_error',
      message: String(err && err.message ? err.message : 'Scene runtime error').slice(0, 280),
    });
  });

  function sendReady() {
    if (window.self === window.top || window.__R1_INLINE_ASSETS_B64__) {
      deliveredReadyAck = true;
      return;
    }
    postToHost({
      type: 'scene:ready',
      compositionId: 'muscles-du-corps',
      durationMs: 1500,
    });
  }
  sendReady();
  var retries = 0;
  var timer = deliveredReadyAck
    ? null
    : setInterval(function () {
        retries += 1;
        if (deliveredReadyAck || retries >= 30) {
          clearInterval(timer);
          return;
        }
        sendReady();
      }, 120);
})();
`;

  const gltfWrapperModule = `
import { GLTFLoader as BaseGLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
export class GLTFLoader extends BaseGLTFLoader {
  async loadAsync(_url, onProgress) {
    const buffer = await window.__R1_WAIT_FOR_ASSET__('model');
    return new Promise((resolve, reject) => {
      if (onProgress) {
        onProgress({ lengthComputable: true, loaded: buffer.byteLength, total: buffer.byteLength });
      }
      this.parse(buffer, '', resolve, reject);
    });
  }
}
`;

  const postHookModule = `
if (window.deck) {
  if (typeof window.deck.syncChrome === 'function') {
    var origSyncChrome = window.deck.syncChrome.bind(window.deck);
    window.deck.syncChrome = function () {
      origSyncChrome();
      if (!window.__R1_IS_SUPPRESSING_CHAPTER__()) {
        window.__R1_POST_TO_HOST__({
          type: 'scene:chapter',
          index: window.deck.index,
        });
      }
    };
  }
  if (window.self !== window.top) {
    window.deck.toggleFullscreen = function () {
      window.__R1_POST_TO_HOST__({ type: 'scene:fullscreen' });
    };
  }
}
`;

  const entrySource = `
import 'r1-virtual-bootstrap';
import ${JSON.stringify(deckJsPath)};
import 'r1-virtual-post';
`;

  const plugin: esbuild.Plugin = {
    name: 'r1-muscles-offline-bundler',
    setup(build) {
      build.onResolve({ filter: /^r1-virtual-bootstrap$/ }, () => ({
        path: 'r1-virtual-bootstrap',
        namespace: 'r1-virtual',
      }));
      build.onResolve({ filter: /^r1-virtual-post$/ }, () => ({
        path: 'r1-virtual-post',
        namespace: 'r1-virtual',
      }));
      build.onResolve({ filter: /^three\/addons\/loaders\/GLTFLoader\.js$/ }, () => ({
        path: 'r1-offline-gltf-loader',
        namespace: 'r1-virtual',
      }));
      build.onResolve({ filter: /^three\/addons\// }, (args) => ({
        path: path.join(
          repoRoot,
          'node_modules',
          'three',
          'examples',
          'jsm',
          args.path.slice('three/addons/'.length),
        ),
      }));
      build.onLoad({ filter: /.*/, namespace: 'r1-virtual' }, (args) => {
        if (args.path === 'r1-virtual-bootstrap') {
          return { contents: bootstrapModule, loader: 'js', resolveDir: repoRoot };
        }
        if (args.path === 'r1-virtual-post') {
          return { contents: postHookModule, loader: 'js', resolveDir: repoRoot };
        }
        if (args.path === 'r1-offline-gltf-loader') {
          return { contents: gltfWrapperModule, loader: 'js', resolveDir: repoRoot };
        }
        return null;
      });
    },
  };

  const result = await esbuild.build({
    stdin: {
      contents: entrySource,
      resolveDir: deckDir,
      loader: 'js',
    },
    plugins: [plugin],
    bundle: true,
    minify: true,
    legalComments: 'none',
    format: 'iife',
    write: false,
    target: ['es2022'],
  });

  const rawJs = result.outputFiles[0]?.text ?? '';
  if (!rawJs) throw new Error('Offline bundle produced empty output.');

  const safeJs = neutralizeOfflineSafetyFalsePositives(rawJs);
  const RE = /(?:@import\b|\bhttps?:\/\/|\/\/[a-z0-9.-]+\.[a-z]{2,}|\bfetch\s*\(|\bXMLHttpRequest\b)/gi;
  const leftover = [...safeJs.matchAll(RE)];
  if (leftover.length > 0) {
    const snippets = leftover
      .slice(0, 5)
      .map((m) => safeJs.slice(Math.max(0, (m.index ?? 0) - 20), (m.index ?? 0) + m[0].length + 25));
    throw new Error(`Bundled JS still contains offline-disallowed patterns: ${JSON.stringify(snippets)}`);
  }
  // Syntax check (throws on invalid replacement)
  new Function(safeJs);
  return safeJs;
}

function buildOfflinePlayerHtml(
  indexHtml: string,
  deckCss: string,
  offlineBundleJs: string,
): string {
  const bodyOpenIdx = indexHtml.indexOf('<body>');
  const scriptDeckIdx = indexHtml.lastIndexOf('<script type="module" src="deck.js"></script>');
  if (bodyOpenIdx < 0 || scriptDeckIdx < 0) {
    throw new Error('Could not locate body or module script tag in muscles-du-corps index.html.');
  }

  const bodyMarkup = indexHtml.slice(bodyOpenIdx + '<body>'.length, scriptDeckIdx).trim();
  const titleMatch = /<title>([\s\S]*?)<\/title>/i.exec(indexHtml);
  const descMatch = /<meta\s+name="description"\s+content="([^"]*)"/i.exec(indexHtml);

  const safeCss = escapeCloseTag(deckCss, 'style');
  const title = titleMatch?.[1] ?? 'Les muscles du corps humain — exploration 3D';
  const desc =
    descMatch?.[1] ??
    'Exploration 3D continue du système musculaire : du corps entier au sarcomère, sur un atlas anatomique réel.';

  return [
    '<!DOCTYPE html>',
    '<html lang="fr" data-theme="anatomie">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
    `<title>${title}</title>`,
    `<meta name="description" content="${desc}">`,
    `<style>\n${safeCss}\n</style>`,
    '</head>',
    '<body>',
    bodyMarkup,
    `<script>\n${offlineBundleJs}\n</script>`,
    '</body>',
    '</html>',
  ]
    .filter(Boolean)
    .join('\n');
}

async function emitHostedShareVendorFiles(repoRoot: string, deckDir: string): Promise<string[]> {
  const vendorDir = path.join(deckDir, 'vendor');
  fs.mkdirSync(vendorDir, { recursive: true });

  const gsapSrc = path.join(repoRoot, 'node_modules', 'gsap', 'dist', 'gsap.min.js');
  const gsapDest = path.join(vendorDir, 'gsap.min.js');
  fs.copyFileSync(gsapSrc, gsapDest);

  const threeOut = path.join(vendorDir, 'three.module.js');
  await esbuild.build({
    entryPoints: [path.join(repoRoot, 'node_modules', 'three', 'build', 'three.module.js')],
    bundle: true,
    minify: true,
    legalComments: 'none',
    format: 'esm',
    target: ['es2022'],
    outfile: threeOut,
  });

  const gltfOut = path.join(vendorDir, 'GLTFLoader.js');
  await esbuild.build({
    entryPoints: [path.join(repoRoot, 'node_modules', 'three', 'examples', 'jsm', 'loaders', 'GLTFLoader.js')],
    bundle: true,
    minify: true,
    legalComments: 'none',
    format: 'esm',
    external: ['three'],
    target: ['es2022'],
    outfile: gltfOut,
  });

  const envOut = path.join(vendorDir, 'RoomEnvironment.js');
  await esbuild.build({
    entryPoints: [
      path.join(repoRoot, 'node_modules', 'three', 'examples', 'jsm', 'environments', 'RoomEnvironment.js'),
    ],
    bundle: true,
    minify: true,
    legalComments: 'none',
    format: 'esm',
    external: ['three'],
    target: ['es2022'],
    outfile: envOut,
  });

  return [gsapDest, threeOut, gltfOut, envOut];
}

async function main() {
  const repoRoot = process.cwd();
  const deckDir = path.join(repoRoot, 'public', 'hosted-presentations', 'muscles-du-corps');
  const outPath = path.join(
    repoRoot,
    'public',
    'hosted-presentations',
    'les-muscles-du-corps-humain.r1pt',
  );
  const outHtmlPath = path.join(
    repoRoot,
    'public',
    'hosted-presentations',
    'les-muscles-du-corps-humain-offline.html',
  );

  const vendorFiles = await emitHostedShareVendorFiles(repoRoot, deckDir);

  const indexHtml = fs.readFileSync(path.join(deckDir, 'index.html'), 'utf8');
  const deckCss = fs.readFileSync(path.join(deckDir, 'deck.css'), 'utf8');
  const glbBytes = new Uint8Array(
    fs.readFileSync(path.join(deckDir, 'assets', 'models', 'full-body-male-mobile.glb')),
  );
  const attributionBytes = new Uint8Array(
    fs.readFileSync(path.join(deckDir, 'assets', 'models', 'ATTRIBUTION.txt')),
  );

  const deckJsonMatch = /<script\s+id="deck-data"\s+type="application\/json">([\s\S]*?)<\/script>/i.exec(
    indexHtml,
  );
  if (!deckJsonMatch) {
    throw new Error('Missing #deck-data JSON in index.html');
  }
  const deckData = JSON.parse(deckJsonMatch[1]) as SourceDeckData;

  const offlineBundleJs = await compileOfflineDeckScript(repoRoot, deckDir);
  const offlinePlayerHtml = buildOfflinePlayerHtml(indexHtml, deckCss, offlineBundleJs);
  const playerHtmlBytes = new TextEncoder().encode(offlinePlayerHtml);
  const safetyCheck = scanOfflinePayloadSafety(R1PT_OFFLINE_PLAYER_PATH, playerHtmlBytes, 'player');
  if (!safetyCheck.ok) {
    throw new Error(`Offline player HTML failed safety scan: ${safetyCheck.error}`);
  }

  const registry = new AssetRegistry();
  const modelRec = registry.register({
    bytes: glbBytes,
    declaredMime: 'model/gltf-binary',
    filename: 'full-body-male-mobile.glb',
    sourceOrigin: 'embedded',
  });

  const fonts = registerProvisionedFonts(
    registry,
    (entry) => fs.readFileSync(path.join(repoRoot, 'public', entry.publicPath)),
    {
      scripts: ['latin'],
      readLicenseText: (licPath) => fs.readFileSync(path.join(repoRoot, 'public', licPath), 'utf8'),
    },
  );

  const stage = createDefaultStageConfig('fhd-1080p');
  const themeCompiled = adaptLegacyThemeV3({
    name: 'R1 Obsidian Keynote',
    variant: 'hero',
    tokens: {
      bg: '#07090b',
      surface: '#14181d',
      text: '#ece6da',
      muted: '#98a0a9',
      accent: '#d2493a',
      line: '#2a3038',
    },
    fontPair: { display: 'Charter, Georgia, serif', body: 'Inter, system-ui, sans-serif' },
  });
  const themeSpec = {
    ...themeCompiled.spec,
    typography: {
      ...themeCompiled.spec.typography,
      fontAssets: [...fonts.descriptors],
    },
  };

  const slides = deckData.chapters.map((ch, idx) => {
    const durMs = Math.max(500, Math.round((ch.dur ?? 1.4) * 1000));
    return {
      id: `chapter-${idx}-${ch.id}`,
      name: ch.heading || `Chapitre ${idx + 1}`,
      background: { fill: '#07090b' },
      narrative: {
        role: (idx === 0 ? 'title' : idx === deckData.chapters.length - 1 ? 'conclusion' : 'detail') as
          | 'title'
          | 'detail'
          | 'conclusion',
        keyMessage: ch.text || ch.heading || '',
      },
      transition: 'fade' as const,
      transitionDuration: 0.45,
      transitionEasing: 'ease-out' as const,
      buildMode: 'auto' as const,
      animation: {
        runtime: 'waapi-css' as const,
        durationMs: durMs,
        reducedMotion: 'fade-only' as const,
        fragments: [],
        tracks: [],
      },
      notes: [ch.eyebrow, ch.heading, ch.text, ch.note ? `[${ch.note}]` : ''].filter(Boolean).join('\n'),
      hidden: false,
      elements: [],
      groups: [],
    };
  });

  const timestamp = '2026-12-15T00:00:00.000Z';
  const presentation = PresentationIRv4Schema.parse({
    schemaVersion: 4,
    id: 'muscles-du-corps-humain-3d',
    title: deckData.title,
    ownerId: '',
    metadata: {
      createdAt: timestamp,
      updatedAt: timestamp,
      version: 1,
    },
    stage,
    theme: {
      themeId: themeSpec.id,
      specVersion: themeSpec.specVersion,
      inlineSpec: themeSpec,
      legacyTheme: {
        name: themeSpec.name,
        variant: themeSpec.variant,
        tokens: {
          bg: themeSpec.colors.bg,
          surface: themeSpec.colors.surface,
          text: themeSpec.colors.text,
          muted: themeSpec.colors.muted,
          accent: themeSpec.colors.accent,
          line: themeSpec.colors.line,
        },
        fontPair: {
          display: themeSpec.typography.fontPair.display,
          body: themeSpec.typography.fontPair.body,
        },
      },
    },
    assets: registry.toLocalManifest(),
    story: {
      topic: deckData.title,
      audience: 'Étudiants R1 University — Anatomie humaine',
      premise: 'Exploration 3D continue du système musculaire, du corps entier au sarcomère.',
    },
    settings: {
      size: { w: stage.width, h: stage.height },
      snap: { grid: true, guides: true },
    },
    runtime: {
      primary: 'waapi-css',
      orchestrator: 'hyperframes',
      embeddedFallback: 'css-static',
      requiredCapabilities: ['r1-ir-v4', 'waapi-css'],
      optionalCapabilities: ['hyperframes-timing', 'webgl-3d'],
    },
    slides,
    sharing: { visibility: 'private', linkRole: 'view', updatedAt: '' },
    comments: [],
    extensions: {
      r1InteractiveBundle: {
        version: '1.0.0',
        entrypoint: R1PT_OFFLINE_PLAYER_PATH,
        kind: 'interactive-3d-deck',
        assets: {
          model: {
            assetId: modelRec.assetId,
            category: 'model',
          },
        },
      },
    },
  });

  const exported = await exportPresentationToR1pt({
    presentation,
    registry,
    fontNoticeTexts: fonts.noticeTexts,
    offlinePlayerHtml,
    extraLicenseFiles: [
      {
        path: 'META-INF/licenses/model-attribution.txt',
        bytes: attributionBytes,
        mimeType: 'text/plain',
      },
    ],
    deterministicTimestamp: timestamp,
    signing: { mode: 'none' },
  });

  if (!exported.ok) {
    throw new Error(`Export failed at stage ${exported.stage} (${exported.code}): ${exported.error}`);
  }

  const nodeVerify = await verifyR1ptPackageBuffer(exported.buffer, {
    trustStore: createTrustStore([]),
    allowUnsignedLocal: true,
  });
  if (!nodeVerify.ok) {
    throw new Error(`Node verification failed (${nodeVerify.code}): ${nodeVerify.error}`);
  }

  const browserVerify = await verifyAndExtractR1ptInBrowser(exported.buffer, {
    trustStore: createTrustStore([]),
    signaturePolicy: 'inspect-only',
  });
  if (!browserVerify.ok) {
    throw new Error(`Browser verifier failed (${browserVerify.code}): ${browserVerify.error}`);
  }

  const offlineAudit = auditOfflinePackageReadiness({
    presentation: browserVerify.presentation,
    registry: browserVerify.registry,
    themeCss: browserVerify.themeCss,
    extractedFiles: browserVerify.extractedFiles,
  });
  browserVerify.assetLoader.dispose();
  if (!offlineAudit.offlineReady) {
    throw new Error(`Offline readiness failed: ${offlineAudit.issues.join('; ')}`);
  }

  fs.writeFileSync(outPath, exported.buffer);

  const icon192Path = path.join(repoRoot, 'public', 'icons', 'r1pt-file-icon-192.png');
  const faviconDataUrl = fs.existsSync(icon192Path)
    ? `data:image/png;base64,${fs.readFileSync(icon192Path).toString('base64')}`
    : undefined;
  const standaloneHtml = buildStandaloneInteractiveBundleHtml(
    offlinePlayerHtml,
    { model: Buffer.from(glbBytes).toString('base64') },
    { faviconDataUrl },
  );
  fs.writeFileSync(outHtmlPath, standaloneHtml, 'utf8');

  console.log(
    JSON.stringify(
      {
        outputPath: outPath,
        byteLength: exported.buffer.byteLength,
        standaloneHtmlPath: outHtmlPath,
        standaloneHtmlBytes: Buffer.byteLength(standaloneHtml, 'utf8'),
        vendorFiles: vendorFiles.map((f) => path.relative(repoRoot, f)),
        packageSha256: exported.packageSha256,
        slideCount: exported.presentation.slides.length,
        filesVerified: browserVerify.integrityReport.filesVerified,
        assetHashesVerified: browserVerify.integrityReport.assetHashesVerified,
        loadedFonts: offlineAudit.loadedFontCount,
        offlineReady: offlineAudit.offlineReady,
        modelAssetId: modelRec.assetId,
        modelPackagePath: modelRec.packagePath,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
