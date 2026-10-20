import { describe, expect, it } from 'vitest';
import { en, type Messages } from './messages.en';
import { fr } from './messages.fr';
import { ar } from './messages.ar';
import {
  DEFAULT_LOCALE,
  LOCALES,
  LOCALE_META,
  dirFor,
  isRtl,
  normalizeLocale,
  resolveLocale,
} from './config';

describe('locale configuration', () => {
  it('supports exactly English, French and Arabic', () => {
    expect([...LOCALES]).toEqual(['en', 'fr', 'ar']);
  });

  it('maps Arabic to RTL and English/French to LTR', () => {
    expect(LOCALE_META.ar.dir).toBe('rtl');
    expect(LOCALE_META.en.dir).toBe('ltr');
    expect(LOCALE_META.fr.dir).toBe('ltr');
    expect(dirFor('ar')).toBe('rtl');
    expect(dirFor('en')).toBe('ltr');
    expect(dirFor('fr')).toBe('ltr');
  });

  it('accepts regional tags from a browser without falling back', () => {
    expect(normalizeLocale('ar-EG')).toBe('ar');
    expect(normalizeLocale('fr-CA')).toBe('fr');
    expect(normalizeLocale('en_GB')).toBe('en');
    expect(isRtl('ar-SA')).toBe(true);
  });

  it('falls back to English for anything unknown', () => {
    expect(normalizeLocale('de')).toBeNull();
    expect(resolveLocale('de')).toBe(DEFAULT_LOCALE);
    expect(resolveLocale(null)).toBe('en');
    expect(dirFor(undefined)).toBe('ltr');
  });

  it('names each language in that language, not in English', () => {
    // An endonym is how a reader identifies a language, so these are never
    // translated: "Arabic" must not appear as the Arabic entry.
    expect(LOCALE_META.en.label).toBe('English');
    expect(LOCALE_META.fr.label).toBe('Français');
    expect(LOCALE_META.ar.label).toBe('العربية');
  });

  it('carries a BCP 47 tag for the html lang attribute', () => {
    expect(LOCALE_META.en.htmlLang).toBe('en');
    expect(LOCALE_META.fr.htmlLang).toBe('fr');
    expect(LOCALE_META.ar.htmlLang).toBe('ar');
  });
});

describe('message catalogues', () => {
  const keys = Object.keys(en).sort() as (keyof Messages)[];

  it('translates every key into French', () => {
    const missing = keys.filter((k) => !(k in fr));
    expect(missing).toEqual([]);
  });

  it('translates every key into Arabic', () => {
    const missing = keys.filter((k) => !(k in ar));
    expect(missing).toEqual([]);
  });

  it('adds no keys the English catalogue does not have', () => {
    const extraFr = Object.keys(fr).filter((k) => !(k in en));
    const extraAr = Object.keys(ar).filter((k) => !(k in en));
    expect(extraFr).toEqual([]);
    expect(extraAr).toEqual([]);
  });

  it('leaves no French or Arabic value blank', () => {
    const blankFr = keys.filter((k) => String((fr as Messages)[k]).trim() === '');
    const blankAr = keys.filter((k) => String((ar as Messages)[k]).trim() === '');
    expect(blankFr).toEqual([]);
    expect(blankAr).toEqual([]);
  });

  it('actually differs from English where it must', () => {
    // A catalogue silently copied from English would pass every check above.
    const same = keys.filter((k) => (fr as Messages)[k] === (en as Messages)[k]);
    // A few strings are legitimately identical in French, and one is a proper
    // noun. Listing them is the point: a catalogue silently copied from English
    // would otherwise pass every other check in this file.
    const allowed = [
      'app.name',        // proper noun: the product name
      'nav.beta',        // "In dev" is an English badge in both catalogues
      'nav.aiBadge',     // "AI" is the French abbreviation
      'nav.sections',    // "Sections" is the same word in French
      'courses.mode.dialogue', 'courses.dialogue.title',  // "Dialogue" is a French word too
      'courses.mode.quiz', 'courses.quiz.title',          // "Quiz" likewise
      'courses.dialogue.participants',                    // "Participants" likewise
      'studio.kind.rect',     // "Rectangle" is spelled the same in French
      'studio.kind.ellipse',  // so is "Ellipse"
      'studio.kind.image',    // so is "Image"
      'studio.section.image', // inspector heading, same spelling
      'studio.section.document', // and "Document"
      'courses.participant',   // "Participant" is the same word in French
      'courses.pageOf',        // "Page" is the same word in French
      'dashboard.engagement',  // "Engagement" is the same word in French
      'dashboard.xp',          // "XP" is the same abbreviation
      'progress.total',        // "total" is the same word in French
      'progress.perHundred',   // numeric format, identical
      'settings.bio',          // "Bio" is the same word in French
      'settings.session',      // "Session" is the same word in French
      'settings.deleteConfirmPlaceholder', // "DELETE" is a command, identical
      'teacher.xp',            // "XP" is the same abbreviation
      'assessments.cycles',    // "Cycles" is the same word in French
      'assessments.questionOf',    // pure "{current} / {total}" format
      'assessments.questionProgress', // same, with a "· key" suffix
      'community.invitations', // "Invitations" is the same word in French
      'community.message',     // "Message" is the same word in French
      'community.type.discussion',  // "Discussion" likewise
      'community.type.question',    // so is "Question"
      'community.filter.discussions', // and the plural "Discussions"
      'community.filter.questions',   // and "Questions"
      'progress.gradeRange',   // numeric range, identical in every locale
      'teacher.diagnostics',   // "Diagnostics" is the same word in French
      'teacher.progression',   // "Progression" likewise
      'lab.difficulty.intro',  // "Intro" is the same word in French
      'lab.disciplineLabel',   // "Discipline" is the same word in French
      'lab.sort.discipline',   // so is the sort option "Discipline"
      'plans.name.MAX',        // plan brand names are proper nouns
      'plans.name.X-MAX',
      'plans.name.ULTRA MAX',
      'plans.promo.rowPromotion', // "Promotion" is the same word in French
      'plans.promo.rowTotal',      // "Total" likewise
      'nav.r1tube',            // product brand name, deliberately not translated
      'nav.r1tubeStudio',      // "Studio" is the same word in French
      'community.r1q',         // product surface name, kept as the brand mark
      'community.shorts',      // the short-video format's standard French name
      'r1tube.card.minutes',   // "{count} min" abbreviation is identical
      'r1tube.nav.studio',     // "Studio" is the same word in French
      'studio.field.description', // "Description" is the same word in French
      'r1studio.channel.linkUrl',  // "URL" is the same in French
      'r1studio.content.noDuration', // "—" is a dash in every locale
      'r1studio.nav.playlists',    // "playlists" is standard French too
      'r1studio.page',             // "Page" is the same word in French
      'presentations.m.versionLabel', // "v{n}" is a version marker, not prose
    ];
    expect(same.filter((k) => !allowed.includes(k))).toEqual([]);
  });

  it('keeps interpolation placeholders in every locale', () => {
    const placeholderRe = /\{(\w+)\}/g;
    for (const key of keys) {
      const source = new Set((en as Messages)[key].match(placeholderRe) ?? []);
      for (const [name, table] of [['fr', fr], ['ar', ar]] as const) {
        const target = new Set((table as Messages)[key].match(placeholderRe) ?? []);
        expect([...target].sort(), `${name}:${key}`).toEqual([...source].sort());
      }
    }
  });

  it('writes real Arabic script, not transliterated placeholders', () => {
    expect((ar as Messages)['nav.dashboard']).toMatch(/[\u0600-\u06FF]/);
    expect((ar as Messages)['settings.language']).toBe('اللغة');
  });

  it('covers the Course Generator modes', () => {
    for (const mode of ['course', 'dialogue', 'quiz', 'script']) {
      const k = `courses.mode.${mode}`;
      expect(fr[k as keyof Messages]).toBeTruthy();
      expect(ar[k as keyof Messages]).toMatch(/[\u0600-\u06FF]/);
    }
  });

  it('covers navigation, menus, settings, empty states and validation', () => {
    const required = [
      'nav.dashboard',
      'nav.settings',
      'account.signOut',
      'menu.open',
      'settings.language',
      'courses.nothingYet',
      'courses.emptyHint',
      'error.tooManyRequests',
      'common.cancel',
    ];
    for (const k of required) {
      expect(fr[k as keyof Messages], `fr:${k}`).toBeTruthy();
      expect(ar[k as keyof Messages], `ar:${k}`).toBeTruthy();
    }
  });
});