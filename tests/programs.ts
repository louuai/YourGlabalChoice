/**
 * THE PROGRAM CATALOGUE — EXECUTABLE PROOF
 * ========================================
 *
 * The catalogue decides what a student may apply to and what that costs. Both
 * of those end up on paper — a contract and a receipt — so the assertions here
 * are about two things above all:
 *
 *   1. WHO MAY CHANGE IT. Admin only, refused in the repository as well as in
 *      RLS. A partner has no write of any kind.
 *   2. WHAT A WITHDRAWN PROGRAM DOES. It leaves the application form and stays
 *      on every case that already chose it. Nothing is deleted, ever.
 *
 * It also pins the tariff resolution, because "what does this program cost" now
 * has two possible sources and a wrong answer is a wrong number on a receipt.
 *
 * Run:  npx tsx tests/programs.ts
 */
import { readFileSync } from 'node:fs';
import { mockRepositories } from '@/lib/data/mock/repositories';
import {
  MOCK_APPLICATIONS,
  MOCK_PROGRAMS,
  MOCK_PROGRAM_LEVELS,
} from '@/lib/data/mock/fixtures';
import { ACADEMIC_LEVELS, resolveTariff } from '@/features/programs/levels';
import { programSchema } from '@/features/programs/schemas';
import type { ProgramInput, RepositoryContext } from '@/lib/data/types';

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function section(title: string) {
  console.log(`\n${title}`);
}

const admin: RepositoryContext = { role: 'admin', agencyId: null };
const partner: RepositoryContext = { role: 'partner', agencyId: 'a10001-0000-4000-8000-000000000001' };
const anonymous: RepositoryContext = { role: 'partner', agencyId: null };

const GUESSED_ID = 'program-does-not-exist';

let sequence = 0;
function input(overrides: Partial<ProgramInput> = {}): ProgramInput {
  sequence += 1;
  return {
    name: `Test Program ${sequence}`,
    slug: `test-program-${sequence}`,
    level: 'bachelor',
    speciality: null,
    companyFee: null,
    degree: null,
    description: null,
    durationYears: null,
    language: null,
    imageUrl: null,
    position: 50,
    isActive: false,
    tuitionAmount: null,
    tuitionCurrency: 'USD',
    ...overrides,
  };
}

async function run() {
  const repos = mockRepositories;

  /* ====================================================================== */
  section('1 · The three contract tariffs');
  /* ====================================================================== */

  const levels = await repos.programs.levels(admin);
  check('all three categories are present', levels.length === 3, String(levels.length));
  check(
    'and they are the contract categories, in its order',
    levels.map((l) => l.level).join(',') === ACADEMIC_LEVELS.join(','),
    levels.map((l) => l.level).join(','),
  );

  const bachelor = levels.find((l) => l.level === 'bachelor')!;
  const residency = levels.find((l) => l.level === 'clinical_residency')!;
  const master = levels.find((l) => l.level === 'master')!;

  check('bachelor is the contract figure', bachelor.tuitionAmount === 3800, String(bachelor.tuitionAmount));
  check('clinical residency is the contract figure', residency.tuitionAmount === 3000, String(residency.tuitionAmount));
  check('master is the contract figure', master.tuitionAmount === 3300, String(master.tuitionAmount));
  check('and each carries the $500 company fee',
    [bachelor, residency, master].every((l) => l.companyFee === 500));

  /**
   * READABLE BY EVERYONE. `program_levels_select_all` is `using (true)` in SQL,
   * because an anonymous visitor reads a price on the landing page and a
   * program that inherits its tariff has none of its own to print.
   */
  check('an anonymous caller can read them', (await repos.programs.levels(anonymous)).length === 3);
  check('and so can a partner', (await repos.programs.levels(partner)).length === 3);

  /* ---------------------------------------------------------------------- */
  section('2 · Tariff resolution — the number that reaches a receipt');
  /* ---------------------------------------------------------------------- */

  const tariffs = Object.fromEntries(MOCK_PROGRAM_LEVELS.map((t) => [t.level, t]));

  const inherited = resolveTariff(
    { level: 'bachelor', tuitionAmount: null, tuitionCurrency: 'USD', companyFee: null },
    tariffs,
  );
  check('a program with no price of its own inherits its level',
    inherited.tuitionAmount === 3800 && inherited.source === 'level',
    `${inherited.tuitionAmount}/${inherited.source}`);
  check('and the first year adds the company fee', inherited.firstYearTotal === 4300,
    String(inherited.firstYearTotal));

  const overridden = resolveTariff(
    { level: 'bachelor', tuitionAmount: 4200, tuitionCurrency: 'EUR', companyFee: null },
    tariffs,
  );
  check('its own price wins over the level', overridden.tuitionAmount === 4200,
    String(overridden.tuitionAmount));
  check('and takes its own currency with it', overridden.tuitionCurrency === 'EUR',
    overridden.tuitionCurrency);
  check('while still inheriting the fee', overridden.companyFee === 500,
    String(overridden.companyFee));

  const feeOverride = resolveTariff(
    { level: 'master', tuitionAmount: null, tuitionCurrency: 'USD', companyFee: 0 },
    tariffs,
  );
  check('a zero fee is a real answer, not "inherit"', feeOverride.companyFee === 0,
    String(feeOverride.companyFee));
  check('so the first year is the tuition alone', feeOverride.firstYearTotal === 3300,
    String(feeOverride.firstYearTotal));

  const orphan = resolveTariff(
    { level: null, tuitionAmount: null, tuitionCurrency: 'USD', companyFee: null },
    tariffs,
  );
  check('no level and no price resolves to nothing — never to zero',
    orphan.tuitionAmount === null && orphan.source === 'none' && orphan.firstYearTotal === null);

  /* ---------------------------------------------------------------------- */
  section('3 · Who may change the catalogue');
  /* ---------------------------------------------------------------------- */

  const partnerCreate = await repos.programs.create(partner, input());
  check('a partner cannot create a program',
    !partnerCreate.ok && partnerCreate.error === 'forbidden',
    partnerCreate.ok ? 'accepted' : partnerCreate.error);

  const created = await repos.programs.create(admin, input({ isActive: true }));
  check('an admin can', created.ok && Boolean(created.id), created.error ?? '');
  const createdId = created.id!;

  const partnerUpdate = await repos.programs.update(partner, createdId, input({ name: 'Hijacked' }));
  check('a partner cannot edit one',
    !partnerUpdate.ok && partnerUpdate.error === 'forbidden',
    partnerUpdate.ok ? 'accepted' : partnerUpdate.error);

  const partnerToggle = await repos.programs.setActive(partner, createdId, false);
  check('a partner cannot withdraw one',
    !partnerToggle.ok && partnerToggle.error === 'forbidden',
    partnerToggle.ok ? 'accepted' : partnerToggle.error);

  const partnerTariff = await repos.programs.updateLevel(partner, 'bachelor', {
    tuitionAmount: 1,
    tuitionCurrency: 'USD',
    companyFee: 0,
  });
  check('and a partner cannot rewrite a tariff',
    !partnerTariff.ok && partnerTariff.error === 'forbidden',
    partnerTariff.ok ? 'accepted' : partnerTariff.error);

  check('a partner sees no admin catalogue at all',
    (await repos.programs.listForAdmin(partner)).length === 0);

  const duplicate = await repos.programs.create(admin, input({ slug: 'general-medicine' }));
  check('a duplicate identifier is refused — it is a public URL',
    !duplicate.ok && duplicate.error === 'slugTaken',
    duplicate.ok ? 'accepted' : duplicate.error);

  const ghost = await repos.programs.update(admin, GUESSED_ID, input());
  check('editing a program that does not exist is notFound',
    !ghost.ok && ghost.error === 'notFound', ghost.ok ? 'accepted' : ghost.error);

  const ghostToggle = await repos.programs.setActive(admin, GUESSED_ID, true);
  check('and so is withdrawing one',
    !ghostToggle.ok && ghostToggle.error === 'notFound',
    ghostToggle.ok ? 'accepted' : ghostToggle.error);

  /* ---------------------------------------------------------------------- */
  section('4 · The hierarchy survives a round trip');
  /* ---------------------------------------------------------------------- */

  const withSpeciality = await repos.programs.create(
    admin,
    input({
      level: 'clinical_residency',
      // Entered by an administrator. Nothing in this product ships a
      // speciality, and this test supplies its own precisely so it cannot be
      // mistaken for one.
      speciality: 'Test Speciality',
      isActive: true,
    }),
  );
  check('a program can be created with a level and a speciality', withSpeciality.ok);

  const stored = (await repos.programs.getById(admin, withSpeciality.id!))!;
  check('the level round-trips', stored.level === 'clinical_residency', String(stored.level));
  check('the speciality round-trips', stored.speciality === 'Test Speciality',
    String(stored.speciality));
  check('and its price is the residency tariff, resolved',
    stored.tariff.tuitionAmount === 3000 && stored.tariff.source === 'level',
    `${stored.tariff.tuitionAmount}/${stored.tariff.source}`);

  const edited = await repos.programs.update(
    admin,
    withSpeciality.id!,
    input({ level: 'master', speciality: null, tuitionAmount: 5000, isActive: true, slug: stored.slug, name: stored.name }),
  );
  check('an admin can reclassify it', edited.ok, edited.error ?? '');

  const reread = (await repos.programs.getById(admin, withSpeciality.id!))!;
  check('the new level took', reread.level === 'master', String(reread.level));
  check('the speciality was cleared', reread.speciality === null, String(reread.speciality));
  check('and the override now beats the level',
    reread.tariff.tuitionAmount === 5000 && reread.tariff.source === 'program',
    `${reread.tariff.tuitionAmount}/${reread.tariff.source}`);

  /* ---------------------------------------------------------------------- */
  section('5 · Withdrawing, and what it must not break');
  /* ---------------------------------------------------------------------- */

  /** A program an application already points at. */
  const referencedId = MOCK_APPLICATIONS.find((a) => a.program_id)!.program_id!;
  const referenced = MOCK_PROGRAMS.find((p) => p.id === referencedId)!;
  const wasActive = referenced.is_active;

  const applicationsBefore = MOCK_APPLICATIONS.filter((a) => a.program_id === referencedId).length;
  check('it is genuinely referenced', applicationsBefore > 0, String(applicationsBefore));

  const withdraw = await repos.programs.setActive(admin, referencedId, false);
  check('an admin may withdraw a program applications reference', withdraw.ok,
    withdraw.error ?? '');

  check('nothing was deleted — the row is still there',
    MOCK_PROGRAMS.some((p) => p.id === referencedId));
  check('and no application lost its program',
    MOCK_APPLICATIONS.filter((a) => a.program_id === referencedId).length === applicationsBefore);

  check('it leaves the published catalogue',
    !(await repos.programs.list(anonymous)).some((p) => p.id === referencedId));
  check('for an admin browsing the public site too',
    !(await repos.programs.list(admin)).some((p) => p.id === referencedId));

  check('but an admin still resolves it by id — history stays readable',
    (await repos.programs.getById(admin, referencedId)) !== null);
  check('and the admin catalogue still lists it',
    (await repos.programs.listForAdmin(admin)).some((p) => p.id === referencedId));

  /**
   * THE SUBMISSION GATE. A withdrawn program must be refused for a NEW
   * application — checked in the repository here, and by `submit_application`
   * and `submit_partner_application` in SQL.
   */
  const lateApplication = await repos.applications.submitApplication({
    fullName: 'Late Applicant',
    email: 'late.applicant@example.test',
    phone: '+21650000000',
    nationality: 'TN',
    city: 'Tunis',
    dateOfBirth: '2004-05-01',
    passportNumber: 'LT1234567',
    educationBackground: 'first_year',
    programId: referencedId,
    documents: [
      { kind: 'passport', fileName: 'p.pdf', mimeType: 'application/pdf', sizeBytes: 1024, bytes: new Uint8Array(8) },
      { kind: 'photo', fileName: 'ph.pdf', mimeType: 'application/pdf', sizeBytes: 1024, bytes: new Uint8Array(8) },
      { kind: 'diploma', fileName: 'd.pdf', mimeType: 'application/pdf', sizeBytes: 1024, bytes: new Uint8Array(8) },
    ],
  });
  check('a withdrawn program cannot be applied to',
    !lateApplication.ok && lateApplication.error === 'programUnavailable',
    lateApplication.ok ? 'accepted' : lateApplication.error);

  // Put the catalogue back the way it was found: later sections and other
  // suites read these fixtures.
  await repos.programs.setActive(admin, referencedId, wasActive);
  check('and publishing it again restores it',
    (await repos.programs.list(anonymous)).some((p) => p.id === referencedId) === wasActive);

  /* ---------------------------------------------------------------------- */
  section('6 · A forged identifier gets nothing');
  /* ---------------------------------------------------------------------- */

  check('getById on a guessed id is null',
    (await repos.programs.getById(admin, GUESSED_ID)) === null);
  check('and it is absent from a batched read',
    (await repos.programs.getManyByIds(admin, [GUESSED_ID]))[GUESSED_ID] === undefined);

  const forgedSubmission = await repos.applications.submitApplication({
    fullName: 'Forged Program',
    email: 'forged.program@example.test',
    phone: '+21650000000',
    nationality: 'TN',
    city: 'Tunis',
    dateOfBirth: '2004-05-01',
    passportNumber: 'FG1234567',
    educationBackground: 'first_year',
    programId: GUESSED_ID,
    documents: [
      { kind: 'passport', fileName: 'p.pdf', mimeType: 'application/pdf', sizeBytes: 1024, bytes: new Uint8Array(8) },
      { kind: 'photo', fileName: 'ph.pdf', mimeType: 'application/pdf', sizeBytes: 1024, bytes: new Uint8Array(8) },
      { kind: 'diploma', fileName: 'd.pdf', mimeType: 'application/pdf', sizeBytes: 1024, bytes: new Uint8Array(8) },
    ],
  });
  check('and an application against it is refused',
    !forgedSubmission.ok && forgedSubmission.error === 'programUnavailable',
    forgedSubmission.ok ? 'accepted' : forgedSubmission.error);

  /* ---------------------------------------------------------------------- */
  section('7 · Editing a tariff moves no money');
  /* ---------------------------------------------------------------------- */

  const application = MOCK_APPLICATIONS.find((a) => a.program_id)!;
  const before = await repos.payments.forCase(admin, application.id);
  const accountBefore = before?.account?.totalDue ?? null;

  const raised = await repos.programs.updateLevel(admin, 'bachelor', {
    tuitionAmount: 9999,
    tuitionCurrency: 'USD',
    companyFee: 500,
  });
  check('an admin can edit a tariff', raised.ok, raised.error ?? '');

  const after = await repos.payments.forCase(admin, application.id);
  check('an OPEN account keeps the total it was opened with',
    (after?.account?.totalDue ?? null) === accountBefore,
    `${accountBefore} -> ${after?.account?.totalDue ?? null}`);
  check('every recorded payment is untouched',
    (after?.payments.length ?? 0) === (before?.payments.length ?? 0));

  // Back to the contract figure.
  await repos.programs.updateLevel(admin, 'bachelor', {
    tuitionAmount: 3800,
    tuitionCurrency: 'USD',
    companyFee: 500,
  });

  const badTariff = await repos.programs.updateLevel(admin, 'bachelor', {
    tuitionAmount: 0,
    tuitionCurrency: 'USD',
    companyFee: 0,
  });
  check('a zero tariff is refused', !badTariff.ok && badTariff.error === 'amountInvalid',
    badTariff.ok ? 'accepted' : badTariff.error);

  const badCurrency = await repos.programs.updateLevel(admin, 'bachelor', {
    tuitionAmount: 3800,
    tuitionCurrency: 'dollars',
    companyFee: 500,
  });
  check('and so is a currency that is not ISO 4217',
    !badCurrency.ok && badCurrency.error === 'currencyInvalid',
    badCurrency.ok ? 'accepted' : badCurrency.error);

  /* ---------------------------------------------------------------------- */
  section('8 · The form contract matches the schema');
  /* ---------------------------------------------------------------------- */

  const levelParse = programSchema.safeParse({
    name: 'Schema Check',
    slug: 'schema-check',
    level: 'not_a_level',
    tuitionCurrency: 'USD',
  });
  check('an invented academic level is refused by the schema', !levelParse.success);

  const emptyLevel = programSchema.safeParse({
    name: 'Schema Check',
    slug: 'schema-check',
    level: '',
    tuitionCurrency: 'USD',
  });
  check('an empty one is accepted — unclassified is a real state', emptyLevel.success);

  /**
   * THE WRITE PAYLOAD, compared against the schema.
   *
   * THE BUG THIS WOULD HAVE CAUGHT: the Supabase `create` and `update` listed
   * their columns by hand and both omitted `tuition_amount` and
   * `tuition_currency`, so on the hosted project every price an admin typed was
   * silently discarded. Reads were correct, so nothing failed and nothing
   * looked wrong until somebody asked why no program had a price.
   */
  const repositorySource = readFileSync('src/lib/data/supabase/repositories.ts', 'utf8');
  const payload = repositorySource.slice(
    repositorySource.indexOf('export function programWritePayload'),
    repositorySource.indexOf('type ProgramRow = {'),
  );
  const COLUMNS = [
    'name', 'slug', 'degree', 'description', 'duration_years', 'language',
    'image_url', 'position', 'is_active', 'tuition_amount', 'tuition_currency',
    'level', 'speciality', 'company_fee',
  ];
  const missing = COLUMNS.filter((column) => !payload.includes(`${column}:`));
  check('the Supabase write payload names every column an admin can set',
    missing.length === 0, missing.join(', '));

  const writesTuition = payload.includes('tuition_amount: input.tuitionAmount');
  check('including the tuition, which it once silently dropped', writesTuition);

  const source = readFileSync('src/lib/data/supabase/repositories.ts', 'utf8');
  check('and both writes go through that one function, not two hand-written lists',
    (source.match(/programWritePayload\(input\)/g) ?? []).length === 2,
    String((source.match(/programWritePayload\(input\)/g) ?? []).length));

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
