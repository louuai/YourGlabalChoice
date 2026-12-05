/**
 * WHY CHINA
 * =========
 *
 * The page that answers the question every prospective student arrives with,
 * before any other: why there, and not somewhere else.
 *
 * EVERYTHING ON IT COMES FROM THE AGENCY'S OWN WORDS. The five rows below are
 * the five claims the agency makes on its own site — ranked universities,
 * affordable cost, wide scholarship provision, a choice of teaching language,
 * and access to Asian and international employment. Not one regulatory claim
 * was added: this page says what the agency says, and no more.
 *
 * That restraint is the whole point. A page about the recognition of foreign
 * degrees is the easiest page on a study-abroad site to fill with invented
 * comfort, and the hardest for a student to check.
 *
 * The `tag` is a short label kept out of translation — an exam name, a
 * scholarship programme, a ranking body. `CSC` is the China Scholarship
 * Council and `HSK` the Chinese proficiency test; a student searching either
 * one needs the string exactly as the institutions write it, not a translation
 * of it.
 */

export type RecognitionRoute = {
  id: string;
  /** A single mark, purely as a visual index for the row. */
  flags: readonly string[];
  /** Institution names and exam codes. Never translated — see above. */
  system: string;
};

export const RECOGNITION_ROUTES: readonly RecognitionRoute[] = [
  { id: 'ranking', flags: ['🎓'], system: 'QS · THE' },
  { id: 'cost', flags: ['💰'], system: 'RMB' },
  { id: 'scholarships', flags: ['🏅'], system: 'CSC' },
  { id: 'language', flags: ['🗣️'], system: 'English · HSK' },
  { id: 'career', flags: ['🌏'], system: 'Asia · MENA' },
] as const;

/** The three steps the agency puts between a question and an enrolment. */
export const RECOGNITION_STEPS = ['consultation', 'file', 'visa'] as const;

export type RecognitionStep = (typeof RECOGNITION_STEPS)[number];
