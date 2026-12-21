#!/usr/bin/env node
/**
 * R1 Presentation Engine — Offline Ed25519 Publisher CLI
 *
 * Exclusively loads publisher keys from:
 *   - Private key: %USERPROFILE%\R1-Keys\r1-private.pem  (sign command only)
 *   - Public key:  %USERPROFILE%\R1-Keys\r1-public.pem   (sign / verify / trust-json)
 *
 * Usage:
 *   node scripts/r1pt-sign.mjs sign <input.r1pt> [--out <signed.r1pt>] [--key-id r1-official-2026-01] [--dry-run]
 *   node scripts/r1pt-sign.mjs verify <package.r1pt> [--key-id r1-official-2026-01] [--require-trusted]
 *   node scripts/r1pt-sign.mjs trust-json [--key-id r1-official-2026-01] [--label "R1 University Official"] [--env production] [--out <public.json>]
 *
 * SECURITY INVARIANT:
 *   Private key material is NEVER printed, logged, embedded, uploaded, accepted
 *   via CLI flags, or returned in output/errors.
 */

import { createHash, createPrivateKey, createPublicKey, sign as cryptoSign, timingSafeEqual, verify as cryptoVerify } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';

const OFFICIAL_R1_KEY_ID = 'r1-official-2026-01';
const SPKI_HEADER = '-----BEGIN PUBLIC KEY-----';
const SPKI_FOOTER = '-----END PUBLIC KEY-----';
const PRIVATE_KEY_PEM_RE = /-----BEGIN\s+(?:[A-Z0-9]+\s+)*PRIVATE\s+KEY-----/i;
const FORBIDDEN_KEY_FLAGS = ['--private-key', '--private-key-path', '--key', '--pem', '--secret'];
const STUDIO_V4_SIGNATURE_PATH = 'META-INF/signature.json';
const STUDIO_V4_DOMAIN_PREFIX = Buffer.from('R1PT-MANIFEST-SIG-V1\n', 'utf8');
const STUDIO_V4_DETERMINISTIC_DATE = new Date('2026-01-01T00:00:00.000Z');
const MAX_PACKAGE_BYTES = 150 * 1024 * 1024;
const MAX_ENTRY_COUNT = 1000;
const MAX_RATIO = 100;

function resolveKeyPaths() {
  const base = (process.env.USERPROFILE || '').trim() || os.homedir();
  const dir = path.resolve(base, 'R1-Keys');
  return {
    dir,
    privateKeyPath: path.join(dir, 'r1-private.pem'),
    publicKeyPath: path.join(dir, 'r1-public.pem'),
  };
}

function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function constantTimeHexEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

function compareCodeUnits(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function canonicalizeJson(value, ancestors = new WeakSet()) {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'boolean':
      return value ? 'true' : 'false';
    case 'number':
      if (!Number.isFinite(value)) throw new Error('Canonical JSON cannot encode non-finite number.');
      return Object.is(value, -0) ? '0' : JSON.stringify(value);
    case 'string':
      return JSON.stringify(value);
    case 'object': {
      if (ancestors.has(value)) throw new Error('Canonical JSON cannot encode circular object.');
      ancestors.add(value);
      try {
        if (Array.isArray(value)) {
          return `[${value.map((i) => (i === undefined ? 'null' : canonicalizeJson(i, ancestors))).join(',')}]`;
        }
        const keys = Object.keys(value).sort(compareCodeUnits);
        const parts = [];
        for (const k of keys) {
          if (value[k] === undefined) continue;
          parts.push(`${JSON.stringify(k)}:${canonicalizeJson(value[k], ancestors)}`);
        }
        return `{${parts.join(',')}}`;
      } finally {
        ancestors.delete(value);
      }
    }
    default:
      throw new Error(`Canonical JSON cannot encode value of type ${typeof value}`);
  }
}

function canonicalizeV321Manifest(manifest) {
  const withoutSig = {};
  for (const [k, v] of Object.entries(manifest)) {
    if (k !== 'signature' && v !== undefined) withoutSig[k] = v;
  }
  return canonicalizeJson(withoutSig);
}

function validateKeyId(rawKeyId) {
  const keyId = String(rawKeyId || OFFICIAL_R1_KEY_ID).trim();
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(keyId)) {
    throw new Error(`Invalid keyId "${keyId}" (expected alphanumeric/-/_ up to 80 characters).`);
  }
  return keyId;
}

function loadPublicKeyOnly() {
  const { publicKeyPath } = resolveKeyPaths();
  if (!fs.existsSync(publicKeyPath)) {
    throw new Error(`Public SPKI key not found at "${publicKeyPath}".`);
  }
  const pem = fs.readFileSync(publicKeyPath, 'utf8').replace(/\r\n/g, '\n').trim();
  if (PRIVATE_KEY_PEM_RE.test(pem) || /PRIVATE KEY/i.test(pem)) {
    throw new Error('Private key material detected inside public key file — aborting.');
  }
  if (!pem.startsWith(SPKI_HEADER) || !pem.endsWith(SPKI_FOOTER)) {
    throw new Error(`Expected SPKI public key PEM delimited by "${SPKI_HEADER}" and "${SPKI_FOOTER}".`);
  }
  const pubObj = createPublicKey(pem);
  if (pubObj.asymmetricKeyType !== 'ed25519') {
    throw new Error(`Public key must be Ed25519 (got ${pubObj.asymmetricKeyType || 'unknown'}).`);
  }
  return { publicKeyPath, publicKeyPem: pem, publicKeyObj: pubObj };
}

function loadVerifiedKeyPair() {
  const { privateKeyPath } = resolveKeyPaths();
  const { publicKeyPath, publicKeyPem, publicKeyObj } = loadPublicKeyOnly();
  if (!fs.existsSync(privateKeyPath)) {
    throw new Error(`Private Ed25519 key not found at "${privateKeyPath}".`);
  }
  const privPem = fs.readFileSync(privateKeyPath, 'utf8').replace(/\r\n/g, '\n').trim();
  let privObj;
  try {
    privObj = createPrivateKey(privPem);
  } catch {
    throw new Error(`Failed parsing Ed25519 private key at "${privateKeyPath}".`);
  }
  if (privObj.asymmetricKeyType !== 'ed25519') {
    throw new Error(`Private key must be Ed25519 (got ${privObj.asymmetricKeyType || 'unknown'}).`);
  }
  const derivedDer = createPublicKey(privObj).export({ type: 'spki', format: 'der' });
  const expectedDer = publicKeyObj.export({ type: 'spki', format: 'der' });
  if (derivedDer.byteLength !== expectedDer.byteLength || !timingSafeEqual(derivedDer, expectedDer)) {
    throw new Error('Private key does not match public SPKI key in %USERPROFILE%\\R1-Keys.');
  }
  return { privateKeyPath, publicKeyPath, privateKeyObj: privObj, publicKeyObj, publicKeyPem };
}

function checkRawZipName(rawName) {
  const clean = rawName.endsWith('/') ? rawName.slice(0, -1) : rawName;
  if (!clean) return;
  if (
    clean.includes('\0') ||
    clean.includes('\\') ||
    clean.startsWith('/') ||
    /^[a-zA-Z]:/.test(clean) ||
    clean.split('/').some((seg) => seg === '..' || seg === '.')
  ) {
    throw new Error(`Unsafe ZIP entry path rejected: ${JSON.stringify(rawName)}`);
  }
}

function assertSafeRawZip(zipBytes) {
  if (zipBytes.byteLength < 22) throw new Error('Archive is too small to be a valid ZIP/.r1pt file.');
  if (zipBytes.byteLength > MAX_PACKAGE_BYTES) {
    throw new Error(`Archive size (${zipBytes.byteLength}) exceeds limit (${MAX_PACKAGE_BYTES}).`);
  }
  const buf = Buffer.from(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  if (buf[0] !== 0x50 || buf[1] !== 0x4b || !((buf[2] === 0x03 && buf[3] === 0x04) || (buf[2] === 0x05 && buf[3] === 0x06))) {
    throw new Error('Input file is not a valid ZIP/.r1pt archive.');
  }
  if (buf.readUInt32LE(0) === 0x04034b50 && buf.length >= 30) {
    const nameLen = buf.readUInt16LE(26);
    if (30 + nameLen <= buf.length) {
      checkRawZipName(buf.subarray(30, 30 + nameLen).toString('utf8'));
    }
  }
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error('Missing ZIP End of Central Directory record.');
  const cdOffset = buf.readUInt32LE(eocd + 16);
  const cdSize = buf.readUInt32LE(eocd + 12);
  let cdPos = cdOffset;
  const cdEnd = Math.min(buf.length, cdOffset + cdSize);
  while (cdPos + 46 <= cdEnd) {
    if (buf.readUInt32LE(cdPos) !== 0x02014b50) break;
    const nameLen = buf.readUInt16LE(cdPos + 28);
    const extraLen = buf.readUInt16LE(cdPos + 30);
    const commentLen = buf.readUInt16LE(cdPos + 32);
    if (cdPos + 46 + nameLen > buf.length) break;
    checkRawZipName(buf.subarray(cdPos + 46, cdPos + 46 + nameLen).toString('utf8'));
    cdPos += 46 + nameLen + extraLen + commentLen;
  }
}

function isZipSymlink(entry) {
  if (entry.unixPermissions === null || entry.unixPermissions === undefined) return false;
  const modeNum = typeof entry.unixPermissions === 'string'
    ? Number.parseInt(entry.unixPermissions, 8)
    : entry.unixPermissions;
  if (!Number.isFinite(modeNum)) return false;
  return ((modeNum & 0xffff) & 0o170000) === 0o120000 || (((modeNum >>> 16) & 0xffff) & 0o170000) === 0o120000;
}

async function readArchiveSafely(zipBytes) {
  assertSafeRawZip(zipBytes);
  const zip = await JSZip.loadAsync(zipBytes, { createFolders: false });
  const entries = new Map();
  const seenLower = new Set();
  let count = 0;

  for (const entry of Object.values(zip.files)) {
    const rawName = entry.unsafeOriginalName ?? entry.name;
    if (isZipSymlink(entry)) throw new Error(`Symbolic link entry forbidden: "${rawName}"`);
    if (entry.dir) continue;
    checkRawZipName(rawName);
    const lower = rawName.toLowerCase();
    if (seenLower.has(lower)) throw new Error(`Duplicate or case-colliding ZIP entry: "${rawName}"`);
    seenLower.add(lower);
    count += 1;
    if (count > MAX_ENTRY_COUNT) throw new Error(`Archive exceeds entry limit (${MAX_ENTRY_COUNT}).`);
    const bytes = await entry.async('uint8array');
    const compressed = entry._data?.compressedSize;
    if (typeof compressed === 'number' && compressed > 0 && bytes.byteLength / compressed > MAX_RATIO) {
      throw new Error(`Compression ratio exceeds limit on "${rawName}".`);
    }
    if (!/\.(?:png|jpe?g|webp|avif|gif|ico|woff2?|ttf|wasm|mp4|webm|glb)$/i.test(rawName)) {
      if (PRIVATE_KEY_PEM_RE.test(Buffer.from(bytes).toString('utf8'))) {
        throw new Error(`Private key material detected inside archive entry "${rawName}".`);
      }
    }
    entries.set(rawName, bytes);
  }

  const manifestBytes = entries.get('manifest.json');
  if (!manifestBytes) throw new Error('Archive missing required manifest.json.');
  const manifestObj = JSON.parse(Buffer.from(manifestBytes).toString('utf8'));
  if (!manifestObj || typeof manifestObj !== 'object' || Array.isArray(manifestObj)) {
    throw new Error('manifest.json must be a JSON object.');
  }
  return { entries, manifestObj };
}

function detectAndVerifyIntegrity(entries, manifestObj) {
  if (typeof manifestObj.schemaVersion === 'string' && entries.has('deck.json') && entries.has('tokens.json')) {
    if (!manifestObj.files || typeof manifestObj.files !== 'object' || Array.isArray(manifestObj.files)) {
      throw new Error('Invalid v3.2.1 manifest.files map.');
    }
    for (const fileName of entries.keys()) {
      if (fileName === 'manifest.json') continue;
      if (!(fileName in manifestObj.files)) throw new Error(`Undeclared archive entry: "${fileName}"`);
    }
    for (const [p, expectedHash] of Object.entries(manifestObj.files)) {
      const b = entries.get(p);
      if (!b) throw new Error(`Missing declared file: "${p}"`);
      if (!constantTimeHexEqual(sha256Hex(b), expectedHash)) {
        throw new Error(`SHA-256 integrity mismatch on "${p}"`);
      }
    }
    return 'engine-v3.2.1';
  }

  if (manifestObj.format === 'r1pt' && entries.has('presentation.json') && Array.isArray(manifestObj.files)) {
    const declared = new Set();
    const roles = new Map();
    for (const item of manifestObj.files) {
      if (!item || typeof item.path !== 'string' || typeof item.sha256 !== 'string') {
        throw new Error('Invalid file entry in Studio 4.0 manifest.json.');
      }
      declared.add(item.path);
      roles.set(item.path, typeof item.role === 'string' ? item.role : '');
      const b = entries.get(item.path);
      if (!b) throw new Error(`Missing declared file: "${item.path}"`);
      if (typeof item.byteLength === 'number' && b.byteLength !== item.byteLength) {
        throw new Error(`Byte length mismatch on "${item.path}"`);
      }
      if (!constantTimeHexEqual(sha256Hex(b), item.sha256)) {
        throw new Error(`SHA-256 integrity mismatch on "${item.path}"`);
      }
    }
    for (const fileName of entries.keys()) {
      if (fileName === 'manifest.json' || fileName === STUDIO_V4_SIGNATURE_PATH) continue;
      if (!declared.has(fileName)) throw new Error(`Undeclared archive entry: "${fileName}"`);
    }
    return { kind: 'legacy-studio-v4', declared, roles };
  }

  throw new Error('Unsupported .r1pt format (expected Engine v3.2.1 or Studio 4.0 v4).');
}

async function verifySignedBytes(zipBytes, expectedKeyId, publicKeyObj, requireTrusted) {
  const { entries, manifestObj } = await readArchiveSafely(zipBytes);
  const detected = detectAndVerifyIntegrity(entries, manifestObj);
  const format = typeof detected === 'string' ? detected : detected.kind;

  if (format === 'engine-v3.2.1') {
    const sig = manifestObj.signature;
    if (!sig) {
      if (requireTrusted) throw new Error('Package is unsigned (UNSIGNED_LOCAL) and --require-trusted was set.');
      return { format, status: 'UNSIGNED_LOCAL', keyId: null };
    }
    if (sig.algorithm !== 'Ed25519') throw new Error(`Unsupported signature algorithm: ${String(sig.algorithm)}`);
    if (sig.keyId !== expectedKeyId) throw new Error(`UNKNOWN_KEY: signature keyId "${sig.keyId}" does not match "${expectedKeyId}".`);
    const sigBytes = Buffer.from(sig.value, 'base64');
    if (sigBytes.length !== 64) throw new Error('MALFORMED_SIGNATURE: decoded Ed25519 signature must be 64 bytes.');
    const payload = Buffer.from(canonicalizeV321Manifest(manifestObj), 'utf8');
    if (!cryptoVerify(null, payload, publicKeyObj, sigBytes)) {
      throw new Error('CRYPTO_VERIFICATION_FAILED: Ed25519 signature verification failed.');
    }
    return { format, status: 'VERIFIED_OFFICIAL', keyId: sig.keyId };
  }

  const sigBytesEntry = entries.get(STUDIO_V4_SIGNATURE_PATH);
  if (!sigBytesEntry) {
    if (requireTrusted) throw new Error('Package has no META-INF/signature.json and --require-trusted was set.');
    return { format, status: 'UNSIGNED_LOCAL', keyId: null };
  }
  const env = JSON.parse(Buffer.from(sigBytesEntry).toString('utf8'));
  for (const forbidden of ['publicKey', 'publicKeyPem', 'pubKey', 'privateKey', 'privateKeyPem', 'jwk', 'certificate', 'cert', 'x5c']) {
    if (forbidden in env) throw new Error(`Forbidden embedded key field "${forbidden}" in META-INF/signature.json.`);
  }
  if (env.algorithm !== 'Ed25519' || env.signatureVersion !== '1.0.0') {
    throw new Error('Unsupported Studio 4.0 signature envelope version or algorithm.');
  }
  if (env.keyId !== expectedKeyId) {
    throw new Error(`UNKNOWN_KEY: signature keyId "${env.keyId}" does not match "${expectedKeyId}".`);
  }
  const canonicalManifestBytes = Buffer.from(canonicalizeJson(manifestObj), 'utf8');
  const computedSha = sha256Hex(canonicalManifestBytes);
  if (!constantTimeHexEqual(env.manifestSha256, computedSha)) {
    throw new Error('Signature manifestSha256 mismatch.');
  }
  const sigRaw = Buffer.from(env.signature, 'base64url');
  if (sigRaw.length !== 64) throw new Error('MALFORMED_SIGNATURE: decoded Ed25519 signature must be 64 bytes.');
  const msg = Buffer.concat([STUDIO_V4_DOMAIN_PREFIX, canonicalManifestBytes]);
  if (!cryptoVerify(null, msg, publicKeyObj, sigRaw)) {
    throw new Error('CRYPTO_VERIFICATION_FAILED: Ed25519 signature verification failed.');
  }
  return { format, status: 'VERIFIED_OFFICIAL', keyId: env.keyId };
}

function parseFlags(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (FORBIDDEN_KEY_FLAGS.some((f) => arg === f || arg.startsWith(`${f}=`))) {
      throw new Error(
        `Refusing flag "${arg.split('=')[0]}": private keys are read exclusively from %USERPROFILE%\\R1-Keys\\r1-private.pem.`,
      );
    }
    if (arg === '--dry-run' || arg === '--require-trusted') {
      flags[arg.slice(2)] = true;
    } else if (arg.startsWith('--')) {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) throw new Error(`Flag "${arg}" requires a value.`);
      flags[arg.slice(2)] = next;
      i += 1;
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

async function cmdSign(positionals, flags) {
  const inputPath = positionals[0];
  if (!inputPath) throw new Error('Usage: node scripts/r1pt-sign.mjs sign <input.r1pt> [--out <output.r1pt>] [--key-id <id>] [--dry-run]');
  const resolvedIn = path.resolve(inputPath);
  if (path.extname(resolvedIn).toLowerCase() !== '.r1pt') {
    throw new Error('Input package must have the .r1pt extension.');
  }
  if (!fs.existsSync(resolvedIn)) throw new Error(`Input file not found: "${resolvedIn}"`);

  const keyId = validateKeyId(flags['key-id']);
  const outPath = flags.out
    ? path.resolve(flags.out)
    : resolvedIn.replace(/\.r1pt$/i, '.signed.r1pt');
  if (path.extname(outPath).toLowerCase() !== '.r1pt') {
    throw new Error('Output file must have the .r1pt extension.');
  }

  const { privateKeyObj, publicKeyObj } = loadVerifiedKeyPair();
  const inputBytes = new Uint8Array(fs.readFileSync(resolvedIn));
  const { entries, manifestObj } = await readArchiveSafely(inputBytes);
  const detected = detectAndVerifyIntegrity(entries, manifestObj);
  const format = typeof detected === 'string' ? detected : detected.kind;
  const signedAt = new Date().toISOString();

  let signedBytes;
  if (format === 'engine-v3.2.1') {
    const baseManifest = { ...manifestObj };
    delete baseManifest.signature;
    const payload = Buffer.from(canonicalizeV321Manifest(baseManifest), 'utf8');
    const rawSig = cryptoSign(null, payload, privateKeyObj);
    const signedManifest = {
      ...baseManifest,
      signature: {
        algorithm: 'Ed25519',
        keyId,
        value: rawSig.toString('base64'),
      },
    };
    const signedManifestBytes = Buffer.from(JSON.stringify(signedManifest, null, 2), 'utf8');
    if (PRIVATE_KEY_PEM_RE.test(signedManifestBytes.toString('utf8'))) {
      throw new Error('Aborting: private key marker detected in manifest output.');
    }
    const fixedDate = new Date(signedManifest.createdAt);
    const zip = new JSZip();
    zip.file('manifest.json', signedManifestBytes, { compression: 'DEFLATE', compressionOptions: { level: 6 }, createFolders: false, date: fixedDate });
    for (const p of [...entries.keys()].filter((k) => k !== 'manifest.json').sort(compareCodeUnits)) {
      zip.file(p, entries.get(p), { compression: 'DEFLATE', compressionOptions: { level: 6 }, createFolders: false, date: fixedDate });
    }
    signedBytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  } else {
    const canonicalManifestBytes = Buffer.from(canonicalizeJson(manifestObj), 'utf8');
    const manifestSha256 = sha256Hex(canonicalManifestBytes);
    const msg = Buffer.concat([STUDIO_V4_DOMAIN_PREFIX, canonicalManifestBytes]);
    const rawSig = cryptoSign(null, msg, privateKeyObj);
    const envelope = {
      algorithm: 'Ed25519',
      keyId,
      manifestSha256,
      signature: rawSig.toString('base64url'),
      signatureVersion: '1.0.0',
      signedAt,
    };
    const envelopeBytes = Buffer.from(canonicalizeJson(envelope), 'utf8');
    if (PRIVATE_KEY_PEM_RE.test(envelopeBytes.toString('utf8'))) {
      throw new Error('Aborting: private key marker detected in signature output.');
    }
    const zip = new JSZip();
    const mimetype = entries.get('mimetype');
    if (mimetype) {
      zip.file('mimetype', mimetype, { compression: 'STORE', createFolders: false, date: STUDIO_V4_DETERMINISTIC_DATE });
    }
    for (const p of [...detected.declared].filter((k) => k !== 'mimetype').sort(compareCodeUnits)) {
      const role = detected.roles.get(p) || '';
      const useStore = role === 'asset' || role === 'thumbnail';
      zip.file(p, entries.get(p), {
        compression: useStore ? 'STORE' : 'DEFLATE',
        ...(useStore ? {} : { compressionOptions: { level: 6 } }),
        createFolders: false,
        date: STUDIO_V4_DETERMINISTIC_DATE,
      });
    }
    zip.file('manifest.json', canonicalManifestBytes, { compression: 'DEFLATE', compressionOptions: { level: 6 }, createFolders: false, date: STUDIO_V4_DETERMINISTIC_DATE });
    zip.file(STUDIO_V4_SIGNATURE_PATH, envelopeBytes, { compression: 'DEFLATE', compressionOptions: { level: 6 }, createFolders: false, date: STUDIO_V4_DETERMINISTIC_DATE });
    for (const e of Object.values(zip.files)) e.date = STUDIO_V4_DETERMINISTIC_DATE;
    signedBytes = await zip.generateAsync({ type: 'uint8array', platform: 'UNIX' });
  }

  // Self-verify signed archive before writing to disk
  const verification = await verifySignedBytes(signedBytes, keyId, publicKeyObj, true);
  if (verification.status !== 'VERIFIED_OFFICIAL') {
    throw new Error(`Post-sign verification returned unexpected status: ${verification.status}`);
  }

  if (!flags['dry-run']) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, Buffer.from(signedBytes.buffer, signedBytes.byteOffset, signedBytes.byteLength));
  }

  console.log(JSON.stringify({
    ok: true,
    command: 'sign',
    dryRun: Boolean(flags['dry-run']),
    format: verification.format,
    status: verification.status,
    keyId: verification.keyId,
    outputPath: flags['dry-run'] ? null : outPath,
    byteLength: signedBytes.byteLength,
    packageSha256: sha256Hex(signedBytes),
  }, null, 2));
}

async function cmdVerify(positionals, flags) {
  const inputPath = positionals[0];
  if (!inputPath) throw new Error('Usage: node scripts/r1pt-sign.mjs verify <package.r1pt> [--key-id <id>] [--require-trusted]');
  const resolvedIn = path.resolve(inputPath);
  if (!fs.existsSync(resolvedIn)) throw new Error(`File not found: "${resolvedIn}"`);
  const keyId = validateKeyId(flags['key-id']);
  const { publicKeyObj } = loadPublicKeyOnly();
  const bytes = new Uint8Array(fs.readFileSync(resolvedIn));
  const result = await verifySignedBytes(bytes, keyId, publicKeyObj, Boolean(flags['require-trusted']));
  console.log(JSON.stringify({
    ok: true,
    command: 'verify',
    ...result,
    packageSha256: sha256Hex(bytes),
  }, null, 2));
}

function cmdTrustJson(flags) {
  const keyId = validateKeyId(flags['key-id']);
  const label = String(flags.label || 'R1 University Official').trim();
  const environment = String(flags.env || 'production').trim();
  if (!['production', 'staging', 'development'].includes(environment)) {
    throw new Error(`Invalid --env "${environment}" (expected production | staging | development).`);
  }
  const { publicKeyPem } = loadPublicKeyOnly();
  const payload = {
    configVersion: '1.0.0',
    environment,
    updatedAt: new Date().toISOString(),
    keys: [
      {
        keyId,
        algorithm: 'Ed25519',
        publicKeyPem,
        trustLevel: 'official-r1',
        label,
        status: 'active',
      },
    ],
  };
  const json = JSON.stringify(payload);
  if (flags.out) {
    const outPath = path.resolve(flags.out);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    console.log(JSON.stringify({ ok: true, command: 'trust-json', keyId, environment, outputPath: outPath }));
    return;
  }
  process.stdout.write(`${json}\n`);
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const { positionals, flags } = parseFlags(rest);
  if (command === 'sign') return cmdSign(positionals, flags);
  if (command === 'verify') return cmdVerify(positionals, flags);
  if (command === 'trust-json') return cmdTrustJson(flags);
  throw new Error('Usage: node scripts/r1pt-sign.mjs <sign|verify|trust-json> ...');
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  // Final safety redaction before printing any error
  const safe = PRIVATE_KEY_PEM_RE.test(message) ? 'Redacted error containing private key pattern.' : message;
  console.error(`[r1pt-sign] ERROR: ${safe}`);
  process.exit(1);
});
