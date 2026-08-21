/**
 * R1 Studio — Firebase Hosting deployment provider (server-only).
 *
 * Implements the Firebase Hosting REST flow with ZERO new dependencies:
 *   1. Credential: FIREBASE_HOSTING_ACCESS_TOKEN (CI token) directly, or
 *      FIREBASE_SERVICE_ACCOUNT (full JSON) → RS256 JWT → OAuth2 exchange.
 *   2. Ensure the site exists (create when missing).
 *   3. Create a version → upload files (content-addressed by SHA-256) →
 *      finalize the version → release it to the `live` channel.
 *
 * Credentials NEVER reach the browser: this module is imported exclusively
 * by /api/studio/publish. When no credential is configured the provider
 * reports a clear "not configured" state instead of attempting a doomed
 * deploy.
 */

import { createHash, createSign } from 'node:crypto';

const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const HOSTING_API = 'https://firebasehosting.googleapis.com/v1beta1';
const STORAGE_API = 'https://firebasestorage.googleapis.com/v0/b';
const HOSTING_SCOPE = 'https://www.googleapis.com/auth/firebase.hosting';
const JWT_TTL_SECONDS = 55 * 60;

export type DeployStage =
  | 'credentials'
  | 'site'
  | 'version'
  | 'upload'
  | 'finalize'
  | 'release';

export class DeployError extends Error {
  constructor(
    message: string,
    public readonly stage: DeployStage,
    public readonly status?: number
  ) {
    super(message);
    this.name = 'DeployError';
  }
}

export class NotConfiguredError extends DeployError {
  constructor() {
    super(
      'Publishing is not configured on this R1 deployment. Set FIREBASE_SERVICE_ACCOUNT or FIREBASE_HOSTING_ACCESS_TOKEN for the Firebase Hosting target.',
      'credentials'
    );
    this.name = 'NotConfiguredError';
  }
}

export interface DeployInput {
  /** Firebase project id (server env). */
  firebaseProjectId: string;
  /** Stable, sanitized site id derived server-side from owner+project. */
  siteId: string;
  /** Decoded, validated file bundle. */
  files: Array<{ path: string; bytes: Uint8Array }>;
}

export interface DeployOutput {
  siteId: string;
  versionName: string;
  liveUrl: string;
  fileCount: number;
}

// ─── Credentials ─────────────────────────────────────────────────────────────

interface ServiceAccount {
  client_email: string;
  private_key: string;
  project_id?: string;
}

function readServiceAccount(): ServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as ServiceAccount;
    if (!parsed.client_email || !parsed.private_key) return null;
    return parsed;
  } catch {
    return null;
  }
}

let cachedToken: { token: string; expiresAt: number } | null = null;

function base64Url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

/** Sign an RS256 service-account JWT and exchange it for an access token. */
async function accessTokenFromServiceAccount(account: ServiceAccount): Promise<string> {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64Url(
    JSON.stringify({
      iss: account.client_email,
      scope: HOSTING_SCOPE,
      aud: OAUTH_TOKEN_URL,
      iat: nowSeconds,
      exp: nowSeconds + JWT_TTL_SECONDS,
    })
  );
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${claims}`);
  const signature = signer.sign(account.private_key.replace(/\\n/g, '\n'));
  const assertion = `${header}.${claims}.${base64Url(signature)}`;

  const res = await fetch(OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!res.ok) {
    throw new DeployError('Firebase authentication failed — check the service account credentials.', 'credentials', res.status);
  }
  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new DeployError('Firebase authentication returned no access token.', 'credentials');
  }
  cachedToken = {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000 - 60_000,
  };
  return cachedToken.token;
}

async function getAccessToken(): Promise<string> {
  const ciToken = process.env.FIREBASE_HOSTING_ACCESS_TOKEN;
  if (ciToken && ciToken.trim()) return ciToken.trim();

  if (cachedToken && Date.now() < cachedToken.expiresAt) return cachedToken.token;

  const account = readServiceAccount();
  if (!account) throw new NotConfiguredError();
  return accessTokenFromServiceAccount(account);
}

export function isHostingConfigured(): boolean {
  return Boolean(
    (process.env.FIREBASE_HOSTING_ACCESS_TOKEN && process.env.FIREBASE_HOSTING_ACCESS_TOKEN.trim()) ||
      readServiceAccount()
  );
}

// ─── Site id derivation ──────────────────────────────────────────────────────

/**
 * Stable, DNS-safe site id: slugified project name + short hash of the
 * owner/project pair so different users never collide on the same name.
 */
export function deriveSiteId(projectName: string, ownerRef: string): string {
  const slug = projectName
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'project';
  const hash = createHash('sha256').update(ownerRef).digest('hex').slice(0, 8);
  return `${slug}-${hash}`;
}

// ─── Deployment ──────────────────────────────────────────────────────────────

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

async function apiFetch(url: string, init: RequestInit, stage: DeployStage, okStatuses: number[]): Promise<Response> {
  const token = await getAccessToken();
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init.headers ?? {}),
      Authorization: `Bearer ${token}`,
    },
  });
  if (!okStatuses.includes(res.status)) {
    let detail = '';
    try {
      const body = (await res.json()) as { error?: { message?: string } };
      detail = body.error?.message?.slice(0, 300) ?? '';
    } catch {
      /* non-JSON error body */
    }
    throw new DeployError(
      `Firebase Hosting request failed (${res.status})${detail ? `: ${detail}` : '.'}`,
      stage,
      res.status
    );
  }
  return res;
}

/** Create the site when missing; tolerate "already exists". */
async function ensureSite(firebaseProjectId: string, siteId: string): Promise<void> {
  const get = await fetch(`${HOSTING_API}/projects/${encodeURIComponent(firebaseProjectId)}/sites/${encodeURIComponent(siteId)}`, {
    headers: { Authorization: `Bearer ${await getAccessToken()}` },
  }).catch(() => null);

  if (get && get.ok) return;
  if (get && get.status !== 404) {
    throw new DeployError(`Unable to verify the hosting site (${get.status}).`, 'site', get.status);
  }

  await apiFetch(
    `${HOSTING_API}/projects/${encodeURIComponent(firebaseProjectId)}/sites`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ siteId }),
    },
    'site',
    [200, 201, 409] // 409 = already exists (race with another deploy)
  );
}

export async function deployToFirebaseHosting(input: DeployInput): Promise<DeployOutput> {
  if (!isHostingConfigured()) throw new NotConfiguredError();

  await ensureSite(input.firebaseProjectId, input.siteId);

  // 1. Create version.
  const versionRes = await apiFetch(
    `${HOSTING_API}/sites/${encodeURIComponent(input.siteId)}/versions`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'CREATED' }),
    },
    'version',
    [200, 201]
  );
  const version = (await versionRes.json()) as { name?: string };
  if (!version.name) throw new DeployError('Firebase did not return a version handle.', 'version');
  const versionName: string = version.name;

  // 2. Upload files content-addressed by SHA-256.
  try {
    for (const file of input.files) {
      const hash = sha256Hex(file.bytes);
      const uploadUrl =
        `${STORAGE_API}/${encodeURIComponent(`${input.siteId}.appspot.com`)}/o` +
        `?uploadType=media&name=${encodeURIComponent(`files%2F${hash}`)}`;
      // Node fetch accepts Uint8Array bodies.
      await apiFetch(uploadUrl, { method: 'POST', body: file.bytes as unknown as BodyInit }, 'upload', [200]);
    }
  } catch (err) {
    if (err instanceof DeployError) throw err;
    throw new DeployError('File upload to Firebase failed.', 'upload');
  }

  // 3. Finalize the version.
  await apiFetch(
    `${HOSTING_API}/${versionName}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'FINALIZED' }),
    },
    'finalize',
    [200]
  );

  // 4. Release to the live channel.
  await apiFetch(
    `${HOSTING_API}/sites/${encodeURIComponent(input.siteId)}/channels/live`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ releaseVersionName: versionName }),
    },
    'release',
    [200]
  );

  return {
    siteId: input.siteId,
    versionName,
    liveUrl: `https://${input.siteId}.web.app`,
    fileCount: input.files.length,
  };
}
