#!/usr/bin/env node
/**
 * R1 University asset-upload probe / chunked uploader.
 *
 * WHY THIS EXISTS
 * The Cloudflare Workers asset pipeline rejects this machine's large uploads:
 * wrangler 4.151.3 posts each server-chosen bucket (25-43 MB of files, ~35-57 MB
 * base64 multipart body) as ONE request, and this link resets the connection
 * mid-write ("write ECONNRESET"), so no bucket ever completes. Evidence:
 *   - scripts/r1-debug-upload-capture.ps1 (WRANGLER_LOG=debug) -> every failing
 *     request is POST /workers/assets/upload?base64=true with cause
 *     `Error: write ECONNRESET` / `read ECONNRESET`.
 *   - 612 files were still "new or modified" after every failed deploy: not a
 *     single bucket completed.
 *   - Small multipart bodies (tens of bytes) POST fine and are persisted
 *     server-side (missing count 612 -> 609 after three small uploads).
 *
 * So this tool uploads the SAME files the SAME way, but in small chunks with
 * per-chunk retries. Uploading them once makes the next `npm run deploy:cloudflare`
 * report "No updated asset files to upload" and only ship the worker metadata.
 *
 * It never creates a deployment, never touches secrets, DNS, or production
 * resources. The OAuth token, session JWT and account id are never printed.
 *
 * Usage:
 *   R1_ACCOUNT_ID=<id> node scripts/r1-asset-upload-probe.mjs --upload-missing \
 *       [--chunk-bytes 524288] [--max-bytes 0] [--chunk-attempts 4]
 *
 * Diagnostic-only modes (no bulk upload):
 *   --small N            upload N single files, then diff (resume check)
 *   --large-bucket       post one whole server bucket in ONE request (repro)
 */

import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";

const require = createRequire(import.meta.url);
require(path.resolve("./scripts/r1-slow-network-patch.cjs")); // 120s connect timeout

const args = process.argv.slice(2);
function argValue(flag, fallback) {
  const i = args.indexOf(flag);
  return i !== -1 && args[i + 1] ? args[i + 1] : fallback;
}
const has = (flag) => args.includes(flag);

const assetsDir = path.resolve(argValue("--assets", ".open-next/assets"));
const scriptName = argValue("--script", "r1-school");
const smallCount = Math.max(0, Number(argValue("--small", "3")));
const uploadLargeBucket = has("--large-bucket");
const uploadMissing = has("--upload-missing");
const chunkBytes = Math.max(64 * 1024, Number(argValue("--chunk-bytes", 524288)));
const maxBytes = Number(argValue("--max-bytes", "0"));
const chunkAttempts = Math.max(1, Number(argValue("--chunk-attempts", "4")));
const maxChunkFailures = Math.max(1, Number(argValue("--max-chunk-failures", "8")));

const accountId = process.env.R1_ACCOUNT_ID;
if (!accountId) {
  console.error("probe: R1_ACCOUNT_ID env var is required (the id is never printed)");
  process.exit(2);
}

// ── credentials (values never printed) ──────────────────────────────────────
const appData =
  process.env.APPDATA ?? path.join(process.env.USERPROFILE ?? "", "AppData", "Roaming");
const tomlPath = path.join(
  appData,
  "xdg.config",
  ".wrangler",
  "config",
  "default.toml",
);
let toml = fs.readFileSync(tomlPath, "utf8");
let oauthToken = (toml.match(/^oauth_token\s*=\s*"([^"]+)"/m) ?? [])[1];
let refreshToken = (toml.match(/^refresh_token\s*=\s*"([^"]+)"/m) ?? [])[1] ?? "";
const expiryField = (toml.match(/^expiration_time\s*=\s*"([^"]+)"/m) ?? [])[1];
let tokenExpiry = expiryField ? Date.parse(expiryField) : 0;
if (!oauthToken) {
  console.error("probe: could not read oauth token from wrangler config (never printed)");
  process.exit(2);
}

// The wrangler OAuth access token lives ~1 hour. A staged upload of this size
// runs longer than that, so the probe refreshes it the same way wrangler does
// (POST dash.cloudflare.com/oauth2/token, grant_type=refresh_token) and writes
// the rotated values back into wrangler's own credential file. Token values are
// never printed.
const OAUTH_CLIENT_ID = "54d11594-84e4-41aa-b438-e81b8fa78ee7";
const TOKEN_URL = "https://dash.cloudflare.com/oauth2/token";
const REFRESH_MARGIN_MS = 5 * 60 * 1000;

function persistAuthState() {
  const next = toml
    .replace(/^oauth_token\s*=\s*".*"$/m, `oauth_token = "${oauthToken}"`)
    .replace(/^refresh_token\s*=\s*".*"$/m, `refresh_token = "${refreshToken}"`)
    .replace(
      /^expiration_time\s*=\s*".*"$/m,
      `expiration_time = "${new Date(tokenExpiry).toISOString()}"`,
    );
  fs.writeFileSync(tomlPath, next, "utf8");
  toml = next;
}

async function refreshOAuthToken(reason) {
  if (!refreshToken) {
    console.error("probe: no refresh token available — run `npx wrangler login`");
    return false;
  }
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: OAUTH_CLIENT_ID,
  });
  try {
    const response = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    if (!response.ok) {
      console.error(
        `probe: OAuth refresh (${reason}) failed: HTTP ${response.status} — ` +
          "run `npx wrangler login`",
      );
      return false;
    }
    const data = await response.json();
    oauthToken = data.access_token ?? oauthToken;
    refreshToken = data.refresh_token ?? refreshToken;
    tokenExpiry = Date.now() + (Number(data.expires_in ?? 3600) - 60) * 1000;
    persistAuthState();
    console.log(
      `probe: OAuth access token refreshed (${reason}); valid for ` +
        `${Math.round((tokenExpiry - Date.now()) / 60000)} more minute(s)`,
    );
    return true;
  } catch (error) {
    console.error(
      `probe: OAuth refresh (${reason}) failed: ${error?.cause?.code ?? error?.message}`,
    );
    return false;
  }
}

function tokenIsFresh() {
  return tokenExpiry > Date.now() + REFRESH_MARGIN_MS;
}


function red(s) {
  return String(s).replace(new RegExp(accountId, "g"), "<acct>");
}
function pretty(n) {
  if (n >= 10 * 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + " MB";
  if (n >= 1024) return (n / 1024).toFixed(1) + " KB";
  return Math.round(n) + " B";
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── manifest identical to wrangler's buildAssetManifest ─────────────────────
const blake3 = require("blake3-wasm");
function hashFile(absPath) {
  const base64Contents = fs.readFileSync(absPath).toString("base64");
  const ext = path.extname(absPath).substring(1);
  return blake3.hash(base64Contents + ext).toString("hex").slice(0, 32);
}
const normalizeFilePath = (rel) => "/" + rel.split(path.sep).join("/");

function walk(dir, base, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) walk(full, base, out);
    else out.push(path.relative(base, full));
  }
  return out;
}

console.log(`probe: building manifest from ${red(path.relative(process.cwd(), assetsDir))}...`);
const manifest = {};
const hashToEntry = new Map();
let totalBytes = 0;
for (const rel of walk(assetsDir, assetsDir)) {
  const abs = path.join(assetsDir, rel);
  const size = fs.statSync(abs).size;
  const hash = hashFile(abs);
  manifest[normalizeFilePath(rel)] = { hash, size };
  hashToEntry.set(hash, { hash, key: normalizeFilePath(rel), abs, size });
  totalBytes += size;
}
console.log(`probe: manifest has ${Object.keys(manifest).length} files, ${pretty(totalBytes)} total`);

// ── HTTP layer ──────────────────────────────────────────────────────────────
const api = "https://api.cloudflare.com/client/v4";

async function apiFetch(resource, init, label) {
  if (!tokenIsFresh()) {
    await refreshOAuthToken("token near expiry");
  }
  const started = Date.now();
  try {
    const response = await fetch(`${api}${resource}`, {
      ...init,
      headers: init.headers?.Authorization
        ? init.headers
        : { ...init.headers, Authorization: `Bearer ${oauthToken}` },
    });
    const ms = (Date.now() - started) / 1000;
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* non-JSON body */
    }
    const ok = response.status < 400 && json?.success === true;
    if (!ok) {
      const cfErr = json?.errors?.[0];
      console.error(
        `probe: ${label}: HTTP ${response.status} after ${ms.toFixed(1)}s — ` +
          `${cfErr ? cfErr.code + " " + cfErr.message : text.slice(0, 140)}`,
      );
    }
    return { ok, status: response.status, json, ms };
  } catch (error) {
    const ms = (Date.now() - started) / 1000;
    const cause = error?.cause ?? {};
    const cls = cause.code ?? error?.code ?? error?.name ?? "UnknownError";
    console.error(
      `probe: ${label}: FETCH FAILED after ${ms.toFixed(1)}s — ${cls}: ${cause.message ?? error.message}` +
        (cause.syscall ? ` (syscall: ${cause.syscall})` : "") +
        (cause.errno !== undefined ? ` (errno: ${cause.errno})` : ""),
    );
    return { ok: false, status: 0, json: null, ms, cls };
  }
}

// ── session handling ─────────────────────────────────────────────────────────
let sessionJwt = null;

// The asset-upload session JWT also has a limited lifetime (the earlier run
// started failing with 401 "Unauthorized" once it aged out). Decode its exp and
// refresh the session before it dies rather than after.
function sessionJwtExpired() {
  if (!sessionJwt) return true;
  try {
    const payload = JSON.parse(Buffer.from(sessionJwt.split(".")[1], "base64").toString());
    const exp = Number(payload.exp) * 1000;
    return !Number.isFinite(exp) || exp < Date.now() + 60_000;
  } catch {
    return false; // unparseable -> assume usable, the 401 path handles it
  }
}

async function openSession(label) {
  const res = await apiFetch(
    `/accounts/${accountId}/workers/scripts/${scriptName}/assets-upload-session`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ manifest }),
    },
    label,
  );
  if (!res.ok) return null;
  sessionJwt = res.json.result.jwt;
  return res.json.result.buckets;
}

function contentTypeOf(abs) {
  const table = {
    ".json": "application/json",
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".css": "text/css",
    ".html": "text/html",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".txt": "text/plain",
    ".md": "text/markdown",
  };
  return table[path.extname(abs).toLowerCase()] ?? "application/octet-stream";
}

async function multipartUpload(entries, label) {
  const payload = new FormData();
  for (const entry of entries) {
    const file = new File(
      [fs.readFileSync(entry.abs).toString("base64")],
      entry.hash,
      { type: contentTypeOf(entry.abs) },
    );
    payload.append(entry.hash, file, entry.hash);
  }
  return apiFetch(
    `/accounts/${accountId}/workers/assets/upload?base64=true`,
    { method: "POST", headers: { Authorization: `Bearer ${sessionJwt}` }, body: payload },
    label,
  );
}

let buckets = await openSession("assets-upload-session (initial diff)");
if (!buckets) {
  console.error("probe: cannot continue without an upload session");
  process.exit(1);
}
const baselineMissing = buckets.flat().length;
console.log(`probe: baseline — files missing server-side: ${baselineMissing}`);

const bucketStats = buckets.map((bucket) => {
  const entries = bucket.map((h) => hashToEntry.get(h)).filter(Boolean);
  return { files: entries.length, bytes: entries.reduce((t, e) => t + e.size, 0) };
});
if (bucketStats.length) {
  const bytes = bucketStats.map((s) => s.bytes);
  console.log(
    `probe: server chose ${buckets.length} upload request(s) — files/bucket: ` +
      `min ${Math.min(...bucketStats.map((s) => s.files))}, max ${Math.max(...bucketStats.map((s) => s.files))}; ` +
      `body bytes/bucket: min ${pretty(Math.min(...bytes))}, max ${pretty(Math.max(...bytes))}`,
  );
}

// ── mode A: small single-file uploads (resume proof) ────────────────────────
if (smallCount > 0) {
  const subset = buckets.flat().slice(0, smallCount).map((h) => hashToEntry.get(h)).filter(Boolean);
  console.log(`probe: SMALL-request test — ${subset.length} file(s)`);
  for (const entry of subset) {
    await multipartUpload([entry], `SMALL upload ${entry.key} (${pretty(entry.size)})`);
  }
}

// ── mode B: reproduce wrangler's single large bucket request ────────────────
if (uploadLargeBucket) {
  const stats = bucketStats
    .map((s, index) => ({ index, ...s }))
    .sort((a, b) => b.bytes - a.bytes);
  const target = stats[0]?.index ?? 0;
  const entries = buckets[target].map((h) => hashToEntry.get(h)).filter(Boolean);
  console.log(
    `probe: LARGE-bucket test — bucket #${target}: ${entries.length} files, ` +
      `${pretty(entries.reduce((t, e) => t + e.size, 0))} in ONE request`,
  );
  const res = await multipartUpload(entries, "LARGE upload attempt 1");
  console.log(`probe: large bucket result: ${res.ok ? "OK" : "FAILED (" + (res.cls ?? res.status) + ")"}`);
}

// ── mode C: chunked upload of everything the server still reports missing ───
if (uploadMissing) {
  const missing = buckets
    .flat()
    .map((h) => hashToEntry.get(h))
    .filter(Boolean)
    .sort((a, b) => a.size - b.size);

  let uploadedRaw = 0;
  let chunkIndex = 0;
  let failures = 0;
  let authBroken = false;
  const queue = missing.slice();
  console.log(
    `probe: chunked upload — ${queue.length} missing file(s), ` +
      `${pretty(queue.reduce((t, e) => t + e.size, 0))}, chunk cap ${pretty(chunkBytes)} raw`,
  );

  while (queue.length > 0) {
    if (maxBytes > 0 && uploadedRaw >= maxBytes) {
      console.log(`probe: --max-bytes ${pretty(maxBytes)} reached; stopping this run`);
      break;
    }
    const chunk = [];
    let size = 0;
    while (queue.length > 0) {
      const next = queue[0];
      if (chunk.length > 0 && size + next.size > chunkBytes) break;
      chunk.push(queue.shift());
      size += next.size;
      if (size >= chunkBytes) break;
    }

    let ok = false;
    for (let attempt = 1; attempt <= chunkAttempts && !ok; attempt++) {
      if (sessionJwtExpired()) {
        const fresh = await openSession("assets-upload-session (proactive refresh)");
        if (!fresh) {
          authBroken = true;
          break;
        }
      }
      const res = await multipartUpload(
        chunk,
        `CHUNK #${chunkIndex} ${chunk.length} file(s) ${pretty(size)} attempt ${attempt}`,
      );
      if (res.ok) {
        ok = true;
        uploadedRaw += size;
        console.log(
          `probe: chunk #${chunkIndex} OK in ${res.ms.toFixed(1)}s ` +
            `(${pretty(size)} raw, ~${pretty(size * 1.37)} body); progress ${pretty(uploadedRaw)}`,
        );
      } else if (res.status === 401) {
        console.log("probe: request rejected (401) — refreshing OAuth token and session");
        await refreshOAuthToken("HTTP 401 from asset upload endpoint");
        const fresh = await openSession("assets-upload-session (re-auth)");
        if (!fresh) {
          authBroken = true;
          break;
        }
      } else {
        const backoff = Math.min(30000, 2000 * 2 ** (attempt - 1));
        console.log(`probe: chunk #${chunkIndex} failed, retrying in ${backoff}ms`);
        await sleep(backoff);
      }
    }
    if (authBroken) {
      console.error("probe: cannot re-authenticate — stopping this run");
      break;
    }
    if (!ok) {
      failures++;
      console.error(
        `probe: chunk #${chunkIndex} gave up after ${chunkAttempts} attempts ` +
          `(${chunk.length} file(s), ${pretty(size)}) — re-queueing them`,
      );
      queue.unshift(...chunk);
      if (failures >= maxChunkFailures) {
        console.error("probe: too many chunk failures — stopping this run");
        break;
      }
    }
    chunkIndex++;
  }
  console.log(`probe: chunked upload finished: ${pretty(uploadedRaw)} raw uploaded in ${chunkIndex} chunk(s)`);
}

// ── resume check: what is still missing server-side? ────────────────────────
{
  const res = await apiFetch(
    `/accounts/${accountId}/workers/scripts/${scriptName}/assets-upload-session`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ manifest }),
    },
    "assets-upload-session (final diff)",
  );
  if (res.ok && res.json?.result?.buckets) {
    const stillMissing = res.json.result.buckets.flat().length;
    console.log(
      `probe: RESUME CHECK — still missing server-side: ${stillMissing} ` +
        `(baseline ${baselineMissing}, uploaded ${baselineMissing - stillMissing})`,
    );
  } else {
    console.error(
      `probe: RESUME CHECK failed — could not read the final diff ` +
        `(HTTP ${res.status ?? "network error"})`,
    );
  }
}
