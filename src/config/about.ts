/**
 * WHAT THE COMPANY ACTUALLY UNDERTAKES
 * ====================================
 *
 * The About page used to be three sentences. Everything below it now comes
 * from ONE source: the tripartite study contract the client already publishes
 * on this site (`public/media/contract your choice final.pdf`), signed by the
 * student, the company and the institute.
 *
 * That choice is deliberate and it is the whole point. Marketing copy about a
 * company's "commitment to students" is worth nothing, because nobody signed
 * it. A contract clause is worth something, because the student holds a
 * counter-signed copy of it and the company can be held to it. So the About
 * page says only what the contract says, in the contract's own order:
 *
 *   · the three service phases, from the contract's "About Your Choice"
 *     introduction — admission and documents, visa and travel, housing and
 *     registration;
 *   · four undertakings taken from sections IV and V — the protection of
 *     enrolled students, the student's right to demand the promised services,
 *     emergency support, and how long the agreement lasts.
 *
 * NOTHING IS ADDED. No figure, no promise, no "we have helped N students"
 * appears here, because none of that is in the contract. If the client wants
 * more on this page, the honest way to get it is to put it in the contract.
 *
 * The prose lives in `messages/*.json` under `about`; this file holds only the
 * ids and their order. The icons are chosen in the page, where they are real
 * imported components rather than strings that could name nothing.
 */

export const ABOUT_PHASES = ['admission', 'visa', 'arrival'] as const;
export type AboutPhase = (typeof ABOUT_PHASES)[number];

export const ABOUT_COMMITMENTS = [
  'protection',
  'accountability',
  'emergency',
  'duration',
] as const;
export type AboutCommitment = (typeof ABOUT_COMMITMENTS)[number];
