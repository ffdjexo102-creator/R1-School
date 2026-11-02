'use strict';

/**
 * Persisted desktop-shell preferences (userData/preferences.json).
 *
 * Deliberately separate from window state: these are user choices, not
 * geometry. Unknown keys are preserved on write so future settings ride
 * along without migrations.
 */

const fs = require('node:fs');
const path = require('node:path');

const FILENAME = 'preferences.json';

function prefsFile(userDataPath) {
  return path.join(userDataPath, FILENAME);
}

function loadPreferences(userDataPath) {
  try {
    // Tolerate a UTF-8 BOM (common when other Windows tools write this file).
    const raw = fs.readFileSync(prefsFile(userDataPath), 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function savePreferences(userDataPath, prefs) {
  try {
    fs.mkdirSync(userDataPath, { recursive: true });
    fs.writeFileSync(prefsFile(userDataPath), JSON.stringify(prefs, null, 2), 'utf8');
  } catch { /* best-effort */ }
}

module.exports = { loadPreferences, savePreferences };
