import type { AcademicLevel } from '@/types';

/**
 * ACADEMIC LEVELS AND WHAT THEY COST
 * ==================================
 *
 * The three categories the YCG enrolment contract names, and the one place
 * that decides what a given program actually charges.
 *
 * NO `server-only`: the admin form, the intake wizard and the public pages all
 * need the same answer the server computes. A price the browser derives
 * differently from the server is a price that changes when you press submit.
 *
 * WHY RESOLUTION IS A FUNCTION AND NOT A COLUMN
 *
 * A program may override its level's tariff, so "what does this program cost"
 * has two inputs and one answer. Written out at each call site — the landing
 * page, `/programs`, the admin table, the payment suggestion — it would be
 * written four times and would disagree the first time somebody changed one of
 * them. It is computed here, once, and every screen reads the result.
 *
 * WHAT THIS MODULE IS NOT: a price list. It holds no figures. The three
 * tariffs live in `public.program_levels`, are seeded from the contract by the
 * migration, and are edited by an administrator without a deploy.
 */

/** The three categories, in the order the contract lists them. */
export const ACADEMIC_LEVELS: readonly AcademicLevel[] = [
  'bachelor',
  'clinical_residency',
  'master',
];

export function isAcademicLevel(value: unknown): value is AcademicLevel {
  return typeof value === 'string' && (ACADEMIC_LEVELS as readonly string[]).includes(value);
}

/** One row of `program_levels`. */
export type LevelTariff = {
  level: AcademicLevel;
  tuitionAmount: number;
  tuitionCurrency: string;
  /** Charged in the first year only. See `resolveTariff`. */
  companyFee: number;
  updatedAt: string;
};

/** The tariff inputs a program carries of its own. Nulls mean "inherit". */
export type ProgramTariffInput = {
  level: AcademicLevel | null;
  tuitionAmount: number | null;
  tuitionCurrency: string;
  companyFee: number | null;
};

export type ResolvedTariff = {
  /** Yearly tuition, or null when neither the program nor a level supplies one. */
  tuitionAmount: number | null;
  tuitionCurrency: string;
  /** One-off, first year only. Null when unknown, 0 when genuinely nothing. */
  companyFee: number | null;
  /** Where the tuition figure came from. Rendered, so an admin can see it. */
  source: 'program' | 'level' | 'none';
  /** Tuition + fee, for the first year. Null when the tuition is unknown. */
  firstYearTotal: number | null;
};

/**
 * What this program charges, and where the figure came from.
 *
 * PRECEDENCE: the program's own value, then its level's, then nothing. Null is
 * "inherit" rather than "free" — the database CHECK already refuses a zero or
 * negative tuition, so a stored figure is always a real price.
 *
 * `firstYearTotal` exists because that is the number a student is quoted and
 * the number an admin opens an account with: the contract charges the company
 * fee in the first year and the yearly tuition every year. Second year and
 * beyond is `tuitionAmount` alone, which no caller needs computed for them.
 *
 * IT SUGGESTS; IT NEVER APPLIES. Nothing here writes to a payment account. An
 * account holds a snapshot taken when it was opened, and this function running
 * again next year cannot move a balance a student already owes.
 */
export function resolveTariff(
  program: ProgramTariffInput,
  tariffs: Partial<Record<AcademicLevel, LevelTariff>>,
): ResolvedTariff {
  const levelTariff = program.level ? (tariffs[program.level] ?? null) : null;

  if (program.tuitionAmount !== null) {
    const companyFee = program.companyFee ?? levelTariff?.companyFee ?? null;
    return {
      tuitionAmount: program.tuitionAmount,
      // The program's own currency wins with its own amount: an override that
      // kept the level's currency would price a program in the wrong money.
      tuitionCurrency: program.tuitionCurrency,
      companyFee,
      source: 'program',
      firstYearTotal: program.tuitionAmount + (companyFee ?? 0),
    };
  }

  if (levelTariff) {
    return {
      tuitionAmount: levelTariff.tuitionAmount,
      tuitionCurrency: levelTariff.tuitionCurrency,
      companyFee: program.companyFee ?? levelTariff.companyFee,
      source: 'level',
      firstYearTotal:
        levelTariff.tuitionAmount + (program.companyFee ?? levelTariff.companyFee),
    };
  }

  /**
   * A program with no price and no level. Legitimate: every row created before
   * the level column existed is in this state, and so is a program published
   * for enquiries before the institute confirms a fee. It simply cannot take a
   * payment — `recordPayment` refuses rather than inventing a figure, because
   * the number lands on a receipt.
   */
  return {
    tuitionAmount: null,
    tuitionCurrency: program.tuitionCurrency,
    companyFee: program.companyFee,
    source: 'none',
    firstYearTotal: null,
  };
}
