#!/usr/bin/env node
/**
 * R1 University Cloudflare Workers deployment wrapper.
 *
 * Why this exists:
 *  - `wrangler deploy` on a Next.js project can auto-detect the framework and
 *    try an unsupported migration path. This wrapper always invokes the
 *    OpenNext Cloudflare adapter explicitly, before Wrangler touches the app.
 *  - The adapter compiles every value from `.env*` into
 *    `.open-next/cloudflare/next-env.mjs`, including server-only secrets such
 *    as `SUPABASE_SERVICE_ROLE_KEY`. This wrapper removes those values after
 *    the adapter build and refuses to continue if any of them remain anywhere
 *    in `.open-next`.
 *  - The app is pinned to Next.js 16.4.2, @opennextjs/cloudflare 1.20.12, and
 *    Wrangler 4.151.3. The wrapper fails fast if any of them drift, instead of
 *    silently deploying an untested combination.
 *
 * Commands:
 *   node scripts/r1-cloudflare.mjs build
 *   node scripts/r1-cloudflare.mjs preview [--port 8788]
 *   node scripts/r1-cloudflare.mjs deploy [--dry-run] [--env <name>]
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const adapterCli = path.join(
  repoRoot,
  "node_modules",
  "@opennextjs",
  "cloudflare",
  "dist",
  "cli",
  "index.js",
);
const wranglerBin = path.join(repoRoot, "node_modules", "wrangler", "bin", "wrangler.js");
const adapterPackageJson = path.join(
  repoRoot,
  "node_modules",
  "@opennextjs",
  "cloudflare",
  "package.json",
);
const nextPackageJson = path.join(repoRoot, "node_modules", "next", "package.json");
const wranglerPackageJson = path.join(repoRoot, "node_modules", "wrangler", "package.json");
const wranglerConfigPath = path.join(repoRoot, "wrangler.jsonc");
const openNextConfigPath = path.join(repoRoot, "open-next.config.ts");
const openNextDir = path.join(repoRoot, ".open-next");
const workerPath = path.join(openNextDir, "worker.js");
const assetsPath = path.join(openNextDir, "assets");
const nextEnvPath = path.join(openNextDir, "cloudflare", "next-env.mjs");

const EXPECTED_NEXT_VERSION = "16.4.2";
const EXPECTED_ADAPTER_VERSION = "1.20.12";
const EXPECTED_WRANGLER_VERSION = "4.151.3";

// Set by sanitizeEmbeddedEnv() so later stages (for example the Wrangler
// dry-run bundle) can be scanned for the same values without reading .env*.
let removedServerValues = [];

const command = process.argv[2];
const extraArgs = process.argv.slice(3);

function log(message) {
  console.log(`[r1-cloudflare] ${message}`);
}

function fail(message) {
  console.error(`[r1-cloudflare] ERROR: ${message}`);
  process.exit(1);
}

function requireFile(file, label) {
  if (!fs.existsSync(file)) {
    fail(`${label} not found at ${path.relative(repoRoot, file) || file}`);
  }
}

function readJson(file, label) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    fail(`could not read ${label} (${path.relative(repoRoot, file)}): ${error.message}`);
  }
}

function formatCommand(args) {
  return args
    .map((arg) => {
      const relative = arg.startsWith(repoRoot) ? path.relative(repoRoot, arg) : arg;
      return /\s/.test(relative) ? JSON.stringify(relative) : relative;
    })
    .join(" ");
}

function runNode(args, { env = {} } = {}) {
  log(`running: node ${formatCommand(args)}`);
  const result = spawnSync(process.execPath, args, {
    cwd: repoRoot,
    stdio: "inherit",
    shell: false,
    env: { ...process.env, ...env },
  });
  if (result.error) {
    fail(`failed to start command: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const code = result.status ?? 1;
    console.error(`[r1-cloudflare] command failed with exit code ${code}`);
    process.exit(code);
  }
}

async function readWranglerConfig() {
  try {
    const { unstable_readConfig } = await import("wrangler");
    return unstable_readConfig({ config: wranglerConfigPath });
  } catch (error) {
    fail(`could not read wrangler.jsonc: ${error.message}`);
  }
}

function assertPathMatches(actual, expected, label) {
  if (!actual) fail(`${label} is missing from wrangler.jsonc`);
  const resolved = path.isAbsolute(actual) ? actual : path.resolve(repoRoot, actual);
  if (path.normalize(resolved) !== path.normalize(expected)) {
    fail(
      `${label} must point to ${path.relative(repoRoot, expected)} (found ${actual}). ` +
        "Run the build and deploy through this wrapper so the adapter output is used.",
    );
  }
}

async function checkToolchain() {
  const [nodeMajor, nodeMinor] = process.versions.node.split(".").map(Number);
  if (!Number.isFinite(nodeMajor) || nodeMajor < 20 || (nodeMajor === 20 && nodeMinor < 9)) {
    fail(`Node.js 20.9 or newer is required by Next.js 16 and Wrangler; found ${process.version}.`);
  }

  requireFile(adapterCli, "OpenNext Cloudflare CLI");
  requireFile(wranglerBin, "Wrangler CLI");
  requireFile(wranglerConfigPath, "Wrangler config");
  requireFile(openNextConfigPath, "OpenNext config");

  const nextPackage = readJson(nextPackageJson, "Next.js package metadata");
  if (nextPackage.version !== EXPECTED_NEXT_VERSION) {
    fail(
      `Expected Next.js ${EXPECTED_NEXT_VERSION} (the tested OpenNext 1.20.12 lane); ` +
        `found ${nextPackage.version}. Update the wrapper and re-test before deploying.`,
    );
  }

  const adapterPackage = readJson(adapterPackageJson, "OpenNext package metadata");
  if (adapterPackage.version !== EXPECTED_ADAPTER_VERSION) {
    fail(
      `Expected @opennextjs/cloudflare ${EXPECTED_ADAPTER_VERSION}; found ${adapterPackage.version}. ` +
        "Do not deploy an untested adapter version.",
    );
  }

  const wranglerPackage = readJson(wranglerPackageJson, "Wrangler package metadata");
  if (wranglerPackage.version !== EXPECTED_WRANGLER_VERSION) {
    fail(
      `Expected wrangler ${EXPECTED_WRANGLER_VERSION}; found ${wranglerPackage.version}. ` +
        "Do not deploy an untested Wrangler version.",
    );
  }

  const wranglerConfig = await readWranglerConfig();
  if (!wranglerConfig.name || wranglerConfig.name.includes("<")) {
    fail("wrangler.jsonc must define a concrete Worker name.");
  }
  assertPathMatches(wranglerConfig.main, workerPath, "wrangler.jsonc main");
  assertPathMatches(wranglerConfig.assets?.directory, assetsPath, "wrangler.jsonc assets.directory");
  if (wranglerConfig.assets?.binding !== "ASSETS") {
    fail('wrangler.jsonc assets.binding must be "ASSETS" for OpenNext.');
  }
  if (!Array.isArray(wranglerConfig.compatibility_flags)) {
    fail("wrangler.jsonc must define compatibility_flags.");
  }
  if (!wranglerConfig.compatibility_flags.includes("nodejs_compat")) {
    fail('wrangler.jsonc compatibility_flags must include "nodejs_compat".');
  }
  const selfReference = (wranglerConfig.services ?? []).find(
    (service) => service.binding === "WORKER_SELF_REFERENCE",
  );
  if (!selfReference || selfReference.service !== wranglerConfig.name) {
    fail(
      "wrangler.jsonc must define WORKER_SELF_REFERENCE with the same service name as the Worker.",
    );
  }

  return wranglerConfig;
}

function walkFiles(directory, files = []) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      walkFiles(fullPath, files);
    } else if (entry.isFile()) {
      files.push(fullPath);
    }
  }
  return files;
}

/**
 * Parse the adapter's `next-env.mjs` into an explicit mode -> value map.
 *
 * The file must contain exactly the three known exports so a format change
 * fails the build instead of silently skipping the sanitizer.
 */
function parseEnvExports(source) {
  const exportsByMode = new Map();
  const pattern = /^export const (production|development|test) = (.+);\r?$/gm;
  let match;
  while ((match = pattern.exec(source)) !== null) {
    const [, mode, json] = match;
    if (exportsByMode.has(mode)) {
      fail(`duplicate ${mode} export in .open-next/cloudflare/next-env.mjs`);
    }
    let parsed;
    try {
      parsed = JSON.parse(json);
    } catch (error) {
      fail(`could not parse the ${mode} block in .open-next/cloudflare/next-env.mjs`);
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      fail(`unexpected ${mode} environment block in .open-next/cloudflare/next-env.mjs`);
    }
    exportsByMode.set(mode, { raw: match[0], value: parsed });
  }

  if (exportsByMode.size !== 3) {
    fail(
      `expected 3 environment exports in .open-next/cloudflare/next-env.mjs, found ${exportsByMode.size}. ` +
        "The adapter output format changed; update the sanitizer before deploying.",
    );
  }
  return exportsByMode;
}

/**
 * Remove server-only values from the adapter's `next-env.mjs`.
 *
 * Only `NEXT_PUBLIC_*` values stay. Those are already inlined into the browser
 * bundle by Next.js and are public by definition. Everything else must be
 * supplied at runtime by Cloudflare (dashboard vars/secrets or `.dev.vars` for
 * local preview).
 */
function sanitizeEmbeddedEnv() {
  requireFile(nextEnvPath, "OpenNext environment bundle");
  const source = fs.readFileSync(nextEnvPath, "utf8");
  const exportsByMode = parseEnvExports(source);
  const removedKeys = new Set();
  const removedValues = [];
  let publicValueCount = 0;
  let output = source;

  for (const [mode, block] of exportsByMode) {
    const kept = {};
    for (const [key, value] of Object.entries(block.value)) {
      if (key.startsWith("NEXT_PUBLIC_")) {
        kept[key] = value;
        publicValueCount += 1;
        continue;
      }
      removedKeys.add(key);
      if (typeof value === "string" && value.length >= 8) {
        removedValues.push({ key, value });
      }
    }
    // Replace with a function so `$` sequences in values are not interpreted.
    output = output.replace(
      block.raw,
      () => `export const ${mode} = ${JSON.stringify(kept)};`,
    );
  }

  fs.writeFileSync(nextEnvPath, output, "utf8");
  if (removedKeys.size > 0) {
    log(
      `removed ${removedKeys.size} server-only env key(s) from the Worker env bundle: ` +
        [...removedKeys].sort().join(", "),
    );
  } else {
    log("no server-only env values were embedded in the Worker env bundle");
  }
  log(`kept ${publicValueCount} NEXT_PUBLIC_* value(s) (public by design)`);

  removedServerValues = removedValues;
  removeCopiedEnvFiles();
  scanDirectoryForSecrets(openNextDir, ".open-next", removedValues);
}

function removeCopiedEnvFiles() {
  const removed = [];
  for (const file of walkFiles(openNextDir)) {
    const base = path.basename(file);
    if (/^\.env(?:\.|$)/.test(base)) {
      fs.rmSync(file, { force: true });
      removed.push(path.relative(openNextDir, file));
    }
  }
  if (removed.length > 0) {
    log(`removed ${removed.length} copied .env* file(s) from .open-next`);
  }
}

function scanDirectoryForSecrets(directory, label, removedValues) {
  const candidates = removedValues.filter(
    ({ value }) => value.length >= 8 && !/^(?:true|false|null|undefined)$/i.test(value),
  );
  if (candidates.length === 0) {
    log(`secret scan skipped for ${label}: no server-only string values long enough to scan`);
    return;
  }

  const hits = [];
  for (const file of walkFiles(directory)) {
    const contents = fs.readFileSync(file);
    for (const { key, value } of candidates) {
      const needles = new Set([value, JSON.stringify(value).slice(1, -1)]);
      for (const needle of needles) {
        if (needle.length >= 8 && contents.includes(Buffer.from(needle))) {
          hits.push({ key, file: path.relative(directory, file) });
          break;
        }
      }
    }
  }

  if (hits.length > 0) {
    const summary = [...new Set(hits.map((hit) => `${hit.key} in ${hit.file}`))]
      .sort()
      .join("; ");
    fail(
      `refusing to continue: server-only environment value(s) are embedded in ${label}. ` +
        `Remove them from the build inputs or extend the sanitizer. Hits: ${summary}`,
    );
  }
  log(`secret scan passed: no server-only env values remain in ${label}`);
}

function assertBuildArtifacts() {
  requireFile(workerPath, "OpenNext Worker bundle");
  requireFile(assetsPath, "OpenNext static assets");
  requireFile(nextEnvPath, "OpenNext environment bundle");
  requireFile(
    path.join(openNextDir, ".build", "open-next.config.edge.mjs"),
    "compiled OpenNext config",
  );
}

function assertSanitizedEnv() {
  const exportsByMode = parseEnvExports(fs.readFileSync(nextEnvPath, "utf8"));
  const nonPublicKeys = [];
  for (const [mode, block] of exportsByMode) {
    for (const key of Object.keys(block.value)) {
      if (!key.startsWith("NEXT_PUBLIC_")) {
        nonPublicKeys.push(`${key} (${mode})`);
      }
    }
  }
  if (nonPublicKeys.length > 0) {
    fail(
      `.open-next/cloudflare/next-env.mjs still contains server-only key(s): ` +
        `${nonPublicKeys.join(", ")}. Re-run \`npm run build:cloudflare\` so the sanitizer can remove them.`,
    );
  }
}

async function build() {
  await checkToolchain();
  if (process.env.R1_DIST_DIR && process.env.R1_DIST_DIR !== ".next") {
    log(`overriding R1_DIST_DIR=${process.env.R1_DIST_DIR} with .next for OpenNext`);
  }
  log(`building Next.js ${EXPECTED_NEXT_VERSION} and OpenNext ${EXPECTED_ADAPTER_VERSION}...`);
  runNode(
    [
      adapterCli,
      "build",
      "--openNextConfigPath",
      "open-next.config.ts",
      "--config",
      "wrangler.jsonc",
    ],
    {
      env: {
        R1_DIST_DIR: ".next",
        NEXT_TELEMETRY_DISABLED: "1",
      },
    },
  );
  assertBuildArtifacts();
  sanitizeEmbeddedEnv();
  assertBuildArtifacts();
  assertSanitizedEnv();
  log("Cloudflare build complete: .open-next/worker.js");
}

function preview() {
  assertBuildArtifacts();
  assertSanitizedEnv();
  log("starting local Wrangler preview (no production resources are touched)");
  if (!fs.existsSync(path.join(repoRoot, ".dev.vars"))) {
    log(
      "note: .dev.vars is absent; server-only runtime secrets will be missing in local preview. " +
        "Copy .dev.vars.example to .dev.vars if you need them.",
    );
  }
  runNode(
    [wranglerBin, "dev", "--config", "wrangler.jsonc", "--local", ...extraArgs],
    {
      env: {
        // The adapter owns .env* handling; Wrangler should only load .dev.vars.
        CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: "false",
      },
    },
  );
}

async function deploy() {
  const dryRun = extraArgs.includes("--dry-run");
  const passthrough = extraArgs.filter((arg) => arg !== "--dry-run");

  await build();

  if (dryRun) {
    const outdir = path.join(repoRoot, ".wrangler", "dry-run");
    fs.rmSync(outdir, { recursive: true, force: true });
    log("bundling and validating the Worker locally (dry run; nothing is uploaded)");
    runNode([
      wranglerBin,
      "deploy",
      "--config",
      "wrangler.jsonc",
      "--dry-run",
      "--outdir",
      outdir,
      ...passthrough,
    ]);
    if (!fs.existsSync(outdir)) {
      fail("Wrangler dry run did not produce .wrangler/dry-run");
    }
    scanDirectoryForSecrets(outdir, ".wrangler/dry-run", removedServerValues);
    log(`dry run complete: ${path.relative(repoRoot, outdir)}`);
    return;
  }

  log("deploying through the OpenNext Cloudflare adapter (explicit, no Wrangler auto-migration)");
  runNode([adapterCli, "deploy", "--config", "wrangler.jsonc", ...passthrough]);
  log("deployment command completed");
}

async function main() {
  if (!command || !["build", "preview", "deploy"].includes(command)) {
    console.error(
      "Usage: node scripts/r1-cloudflare.mjs <build|preview|deploy> [options]\n" +
        "  build                     build Next.js + OpenNext Worker and sanitize env\n" +
        "  preview [--port 8788]     run the built Worker locally with Wrangler\n" +
        "  deploy [--dry-run]        build, validate, then deploy through the adapter\n",
    );
    process.exit(1);
  }

  if (command === "build") {
    await build();
  } else if (command === "preview") {
    preview();
  } else {
    await deploy();
  }
}

main().catch((error) => {
  console.error(`[r1-cloudflare] fatal: ${error?.stack ?? error}`);
  process.exit(1);
});
