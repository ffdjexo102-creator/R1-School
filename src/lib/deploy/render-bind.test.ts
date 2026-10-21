import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { resolveBindHost, resolvePort } from '../../../scripts/r1-bind-host.mjs';

/**
 * Render deployment-readiness contract for the HTTP listener.
 *
 * Render's "Port binding" docs require a web service to bind to a port on
 * host `0.0.0.0`; the platform's load balancer and health check connect to
 * the service there. These tests lock in the two rules that satisfy that
 * requirement:
 *
 *   1. The bind host defaults to 0.0.0.0 and is NEVER taken from the
 *      ambient `HOSTNAME` variable. Linux containers (Docker, and therefore
 *      Render) always set HOSTNAME to the container hostname, which resolves
 *      to the container's own non-loopback IP. Binding there makes
 *      127.0.0.1/PORT unreachable, so the platform proxy never gets a
 *      response and the deploy fails its health check.
 *
 *   2. The port comes from the `PORT` variable Render injects.
 *
 * The measured behaviour this protects against (Linux container semantics):
 *   bind to the container hostname -> bound 172.19.64.1, loopback unreachable
 *   bind to 0.0.0.0                 -> bound 0.0.0.0,        loopback reachable
 */

describe('Render bind host', () => {
  it('defaults to 0.0.0.0 so the platform proxy can reach the service', () => {
    expect(resolveBindHost({})).toBe('0.0.0.0');
  });

  it('ignores the ambient HOSTNAME that Linux containers always set', () => {
    // Docker/Render set HOSTNAME to the container hostname.
    expect(resolveBindHost({ HOSTNAME: 'srv-r1-university-abc123' })).toBe('0.0.0.0');
    expect(resolveBindHost({ HOSTNAME: '0.0.0.0' })).toBe('0.0.0.0');
  });

  it('honours an explicit R1_BIND_HOST override', () => {
    expect(resolveBindHost({ R1_BIND_HOST: '127.0.0.1' })).toBe('127.0.0.1');
    // Blank / whitespace-only values fall back to the safe default.
    expect(resolveBindHost({ R1_BIND_HOST: '' })).toBe('0.0.0.0');
    expect(resolveBindHost({ R1_BIND_HOST: '   ' })).toBe('0.0.0.0');
  });
});

describe('Render port', () => {
  it('uses the PORT variable Render injects', () => {
    expect(resolvePort({ PORT: '10000' })).toBe(10000);
    expect(resolvePort({ PORT: '3000' })).toBe(3000);
  });

  it('falls back to 3000 for local development', () => {
    expect(resolvePort({})).toBe(3000);
    expect(resolvePort({ PORT: '' })).toBe(3000);
  });

  it('never yields an invalid port that would crash the listener', () => {
    expect(resolvePort({ PORT: 'not-a-port' })).toBe(3000);
    expect(resolvePort({ PORT: '0' })).toBe(3000);
    expect(resolvePort({ PORT: '-1' })).toBe(3000);
    expect(resolvePort({ PORT: '70000' })).toBe(3000);
  });
});

describe('server.mjs uses the shared resolver', () => {
  const server = fs.readFileSync(path.join(process.cwd(), 'server.mjs'), 'utf8');

  it('does not derive the bind address from the ambient HOSTNAME', () => {
    expect(server).not.toContain('process.env.HOSTNAME');
  });

  it('resolves the bind host and port through scripts/r1-bind-host.mjs', () => {
    expect(server).toContain("from './scripts/r1-bind-host.mjs'");
    expect(server).toContain('resolveBindHost(process.env)');
    expect(server).toContain('resolvePort(process.env)');
  });
});
