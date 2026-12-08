'use strict';

/**
 * R1 University Desktop — Next.js production standalone entry point.
 *
 * Launched by desktop/server-host.cjs via Electron's bundled Node runtime
 * (`ELECTRON_RUN_AS_NODE=1`). Forces loopback IPv4 binding on the dynamically
 * assigned port and exits immediately when the parent stdin pipe closes so an
 * unexpected main-process termination never leaves an orphaned server process.
 */

const path = require('node:path');

process.env.HOSTNAME = '127.0.0.1';
process.env.R1_BIND_HOST = '127.0.0.1';
process.env.NODE_ENV = 'production';
process.env.R1_DESKTOP = '1';
process.env.NEXT_TELEMETRY_DISABLED = '1';

const exitCleanly = () => {
  process.exit(0);
};

// Exit promptly if the parent Electron process terminates and drops stdin.
try {
  if (process.stdin && typeof process.stdin.on === 'function') {
    process.stdin.resume();
    process.stdin.on('end', exitCleanly);
    process.stdin.on('close', exitCleanly);
    process.stdin.on('error', () => {});
  }
} catch {
  // Ignore stdin setup failures in detached CLI runs.
}

process.on('SIGTERM', exitCleanly);
process.on('SIGINT', exitCleanly);

process.chdir(__dirname);
require(path.join(__dirname, 'server.js'));
