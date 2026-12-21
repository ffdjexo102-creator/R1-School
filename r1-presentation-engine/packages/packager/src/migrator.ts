import {
  DeckDocumentSchema,
  MigrationError,
  type DeckDocument,
  type R1ptManifest,
  type SemVer,
} from '@r1/contracts';

export const CURRENT_SCHEMA_VERSION: SemVer = '3.2.1';
export const CURRENT_PLAYER_VERSION: SemVer = '3.2.1';

export interface ParsedSemVer {
  major: number;
  minor: number;
  patch: number;
}

export function parseSemVer(version: string): ParsedSemVer {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) {
    throw new MigrationError(`Invalid SemVer string: ${JSON.stringify(version)}`, { version });
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

export function compareSemVer(a: string, b: string): -1 | 0 | 1 {
  const pa = parseSemVer(a);
  const pb = parseSemVer(b);
  if (pa.major !== pb.major) return pa.major < pb.major ? -1 : 1;
  if (pa.minor !== pb.minor) return pa.minor < pb.minor ? -1 : 1;
  if (pa.patch !== pb.patch) return pa.patch < pb.patch ? -1 : 1;
  return 0;
}

export interface MigrationReport {
  fromVersion: SemVer;
  toVersion: SemVer;
  migrated: boolean;
  degradedFields: string[];
}

const KNOWN_DECK_KEYS = new Set(['schemaVersion', 'deckId', 'title', 'dir', 'slides']);
const KNOWN_SLIDE_KEYS = new Set(['id', 'dir', 'background', 'speakerNotes', 'elements']);
const KNOWN_ELEMENT_KEYS = new Set(['id', 'morphId', 'primitive', 'gridArea', 'props']);

function stripUnknownObjectKeys(
  obj: Record<string, unknown>,
  allowed: Set<string>,
  prefix: string,
  degradedFields: string[],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (allowed.has(k)) {
      out[k] = v;
    } else {
      degradedFields.push(prefix ? `${prefix}.${k}` : k);
    }
  }
  return out;
}

/**
 * SemVer Schema Migrator (Spec §4.6):
 * - Rejects incompatible Major versions or `minPlayerVersion > currentPlayerVersion`.
 * - Upgrades older Minor/Patch schemas within the same Major version (`3.x.x -> 3.2.1`).
 * - Gracefully degrades newer Minor/Patch schemas within the same Major version by
 *   stripping unknown optional extension fields and recording them in `degradedFields`.
 */
export function migrateDeckSchema(
  rawDeck: unknown,
  manifest: Pick<R1ptManifest, 'schemaVersion' | 'minPlayerVersion' | 'deckId' | 'title'>,
  currentPlayerVersion: SemVer = CURRENT_PLAYER_VERSION,
): { deck: DeckDocument; report: MigrationReport } {
  const from = parseSemVer(manifest.schemaVersion);
  const current = parseSemVer(CURRENT_SCHEMA_VERSION);

  if (from.major !== current.major) {
    throw new MigrationError(
      `Incompatible schema major version ${manifest.schemaVersion} (player supports ${current.major}.x.x)`,
      { schemaVersion: manifest.schemaVersion, supportedMajor: current.major },
    );
  }

  if (compareSemVer(manifest.minPlayerVersion, currentPlayerVersion) > 0) {
    throw new MigrationError(
      `Package requires player >= ${manifest.minPlayerVersion}, current player is ${currentPlayerVersion}`,
      { minPlayerVersion: manifest.minPlayerVersion, currentPlayerVersion },
    );
  }

  if (!rawDeck || typeof rawDeck !== 'object' || Array.isArray(rawDeck)) {
    throw new MigrationError('deck.json must be a JSON object');
  }

  const cmp = compareSemVer(manifest.schemaVersion, CURRENT_SCHEMA_VERSION);
  const degradedFields: string[] = [];
  let candidate = { ...(rawDeck as Record<string, unknown>) };
  let migrated = false;

  // Backward migration within Major 3 (e.g. 3.0.0 / 3.1.0 / 3.2.0 -> 3.2.1)
  if (cmp < 0) {
    migrated = true;
    if (candidate.schemaVersion === undefined) candidate.schemaVersion = CURRENT_SCHEMA_VERSION;
    if (candidate.deckId === undefined) candidate.deckId = manifest.deckId;
    if (candidate.title === undefined) candidate.title = manifest.title;
    if (candidate.dir === undefined) candidate.dir = 'auto';
    candidate.schemaVersion = CURRENT_SCHEMA_VERSION;
  }

  // Forward graceful degradation within same Major (e.g. 3.3.0 -> strip unknown future fields)
  if (cmp > 0) {
    candidate = stripUnknownObjectKeys(candidate, KNOWN_DECK_KEYS, '', degradedFields);
    if (Array.isArray(candidate.slides)) {
      candidate.slides = candidate.slides.map((slide, sIdx) => {
        if (!slide || typeof slide !== 'object' || Array.isArray(slide)) return slide;
        const cleanSlide = stripUnknownObjectKeys(
          slide as Record<string, unknown>,
          KNOWN_SLIDE_KEYS,
          `slides[${sIdx}]`,
          degradedFields,
        );
        if (Array.isArray(cleanSlide.elements)) {
          cleanSlide.elements = cleanSlide.elements.map((el, eIdx) => {
            if (!el || typeof el !== 'object' || Array.isArray(el)) return el;
            return stripUnknownObjectKeys(
              el as Record<string, unknown>,
              KNOWN_ELEMENT_KEYS,
              `slides[${sIdx}].elements[${eIdx}]`,
              degradedFields,
            );
          });
        }
        return cleanSlide;
      });
    }
    candidate.schemaVersion = CURRENT_SCHEMA_VERSION;
  }

  const parsed = DeckDocumentSchema.safeParse(candidate);
  if (!parsed.success) {
    throw new MigrationError(
      `Deck failed strict v${CURRENT_SCHEMA_VERSION} schema validation after migration`,
      { issues: parsed.error.issues },
    );
  }

  return {
    deck: parsed.data,
    report: {
      fromVersion: manifest.schemaVersion,
      toVersion: CURRENT_SCHEMA_VERSION,
      migrated,
      degradedFields,
    },
  };
}
