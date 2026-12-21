import { readR1ptPackage, type LoadedR1ptPackage, type ReadR1ptOptions } from '@r1/packager';
import { resolveEnvironmentTrustedPublicKeys } from '@r1/security/trusted-keys';
import { detectR1ptArchiveFormat, type R1ptArchiveFormat } from '@r1/web-play';

export interface DesktopR1ptIpcPayload {
  ok: true;
  fileName: string;
  byteLength: number;
  bytes: Uint8Array;
}

export type DesktopOpenResult =
  | { kind: 'engine-v3.2.1'; fileName: string; pkg: LoadedR1ptPackage }
  | { kind: 'legacy-studio'; fileName: string; version?: string; bytes: Uint8Array }
  | { kind: 'rejected'; fileName: string; reason: string };

/**
 * Inspects an Electron IPC `.r1pt` binary payload without exposing host paths
 * or mutating the user's original file bytes.
 */
export async function inspectDesktopR1ptPayload(
  payload: DesktopR1ptIpcPayload,
): Promise<R1ptArchiveFormat> {
  return detectR1ptArchiveFormat(payload.bytes);
}

/**
 * Opens an Electron-provided `.r1pt` IPC payload, routing v3.2.1 packages
 * through zero-trust `@r1/packager` verification and keeping legacy v3/v4
 * packages intact for the existing Studio 4.0 desktop player.
 */
export async function openDesktopR1ptPackage(
  payload: DesktopR1ptIpcPayload,
  options?: ReadR1ptOptions,
): Promise<DesktopOpenResult> {
  const format = await detectR1ptArchiveFormat(payload.bytes);
  if (format.kind === 'corrupt' || format.kind === 'unsupported') {
    return {
      kind: 'rejected',
      fileName: payload.fileName,
      reason: format.reason,
    };
  }
  if (format.kind === 'legacy-studio') {
    return {
      kind: 'legacy-studio',
      fileName: payload.fileName,
      version: format.version,
      bytes: payload.bytes,
    };
  }

  try {
    const resolvedPinned = options?.pinnedKeys ?? resolveEnvironmentTrustedPublicKeys();
    const pkg = await readR1ptPackage(payload.bytes, {
      ...options,
      pinnedKeys: resolvedPinned,
    });
    return {
      kind: 'engine-v3.2.1',
      fileName: payload.fileName,
      pkg,
    };
  } catch (err) {
    return {
      kind: 'rejected',
      fileName: payload.fileName,
      reason: err instanceof Error ? err.message : String(err),
    };
  }
}
