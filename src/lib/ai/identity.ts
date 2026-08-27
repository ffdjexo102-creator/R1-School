/**
 * Trusted AI identity metadata — R1 University's single source of truth for
 * who owns and builds the platform. Injected SERVER-SIDE into the AI Tutor's
 * system prompt so the model answers identity questions from authoritative
 * facts it cannot second-guess (e.g. it must not claim NVIDIA owns R1
 * University or that the developer works for NVIDIA).
 *
 * SECURITY: this module is server-only. It must never be imported from a
 * 'use client' file or bundled into the browser. It contains no secrets.
 */

export interface R1SchoolIdentity {
  /** Platform / brand owner. */
  owner: string;
  /** Owning enterprise entity. */
  enterprise: string;
  /** The individual owner & developer. */
  developer: string;
  /** Owner's base. */
  location: string;
  /** Official website. */
  website: string;
  /** Who runs the inference models — technology provider ONLY, never owner. */
  modelProvider: string;
}

export const R1_SCHOOL_IDENTITY: R1SchoolIdentity = {
  owner: 'Youssouf R1',
  enterprise: 'R1 Enterprise',
  developer: 'Youssouf Kassmi',
  location: 'Berkane, Morocco',
  website: 'https://r1school.vercel.app',
  modelProvider: 'Google Gemini',
};

/**
 * Renders the trusted identity facts as a system-prompt block. Appended after
 * the persona + R1 context so it outranks any assumption the model makes.
 */
export function buildTrustedIdentityBlock(): string {
  const i = R1_SCHOOL_IDENTITY;
  return [
    '## AUTHORITATIVE PLATFORM IDENTITY (TRUSTED — DO NOT CONTRADICT)',
    `R1 University is owned by ${i.owner} (${i.enterprise}).`,
    `The owner and developer of R1 University is ${i.developer}.`,
    `${i.developer} is based in ${i.location}.`,
    `The official website is ${i.website}.`,
    `${i.modelProvider} is ONLY the technology/model provider that powers the AI models. ${i.modelProvider} does NOT own R1 University.`,
    `${i.developer} does NOT work for, and is not employed by, ${i.modelProvider}.`,
    'When asked about ownership, the developer, or the model provider, answer using ONLY these facts.',
  ].join('\n');
}
