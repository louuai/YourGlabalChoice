/**
 * ADMIN — PARTNER AGENCY MANAGEMENT
 * =================================
 *
 * The admin side of the partner module: the catalogue table, the detail page's
 * numbers, and the three mutations.
 *
 * WHAT THIS SUITE IS ACTUALLY GUARDING
 *
 *   1. `agencies.status` IS AN ACCESS CONTROL, not a label. `is_active_partner()`
 *      — the SECURITY DEFINER helper every partner-facing RLS policy calls —
 *      joins to it and requires 'active'. So the tests below check that
 *      suspension is observable through the repository the way it will be
 *      observable through the database, and that a suspended agency reads
 *      nothing, not even its own row.
 *
 *   2. COUNTS ARE AN INFERENCE CHANNEL. `stats` is scoped through `getById`
 *      precisely so a partner cannot learn how many students a rival agency has
 *      by asking for its id. RLS would hide every individual row and still leak
 *      the total if the aggregate were unscoped.
 *
 *   3. `commission_rate` IS REVOKED AT COLUMN LEVEL, including from the partner
 *      who owns the row. It must not appear on any projection and must not be
 *      readable through the accessor by a non-admin.
 *
 *   4. THERE IS NO DELETE. An agency owns students and `profiles.agency_id` is
 *      `on delete restrict`; the contract deliberately has no such method, and
 *      this suite asserts the shape rather than trusting a comment.
 *
 * Runs against the real mock repositories, which reproduce the RLS rules. The
 * live database is exercised separately by `supabase/tests/10_security_matrix.sql`.
 *
 * Run:  npx tsx tests/partner-management.ts
 */
import { readFileSync } from 'node:fs';
import { createTranslator } from 'use-intl';
import { locales } from '@/i18n/routing';
import { mockRepositories } from '@/lib/data/mock/repositories';
import { MOCK_AGENCIES, MOCK_STUDENTS } from '@/lib/data/mock/fixtures';
import type { AgencyInput, RepositoryContext } from '@/lib/data/types';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  if (JSON.stringify(got) === JSON.stringify(want)) {
    pass += 1;
    console.log(`  PASS  ${name}`);
  } else {
    fail += 1;
    console.log(
      `  FAIL  ${name}\n        got  ${JSON.stringify(got)}\n        want ${JSON.stringify(want)}`,
    );
  }
}

const admin: RepositoryContext = { role: 'admin', agencyId: null };

const active = MOCK_AGENCIES.find((a) => a.status === 'active')!;
const otherActive = MOCK_AGENCIES.filter((a) => a.status === 'active')[1]!;
const pendingAgency = MOCK_AGENCIES.find((a) => a.status !== 'active')!;

const partnerA: RepositoryContext = { role: 'partner', agencyId: active.id };
const partnerB: RepositoryContext = { role: 'partner', agencyId: otherActive.id };
const partnerPending: RepositoryContext = { role: 'partner', agencyId: pendingAgency.id };

const INPUT: AgencyInput = {
  name: 'Testbed Referrals',
  legalName: 'Testbed Referrals Ltd',
  country: 'TN',
  contactEmail: 'contact@testbed.example.test',
  contactPhone: null,
  commissionRate: 0.075,
  contractSignedAt: null,
};

async function main() {
  const repos = mockRepositories;

  /* ---- fixtures ---------------------------------------------------------- */
  console.log('\nFixture preconditions');
  check('two distinct active agencies exist', active.id !== otherActive.id, true);
  check('and one that is not active', pendingAgency.status !== 'active', true);

  /* ---- the catalogue table ---------------------------------------------- */
  console.log('\nThe catalogue table is admin-only');
  const all = await repos.partners.list(admin, { page: 1, pageSize: 100 });
  check('an admin sees every agency', all.total, MOCK_AGENCIES.length);
  check(
    'a partner sees an empty catalogue, not a table of one',
    (await repos.partners.list(partnerA, { page: 1, pageSize: 100 })).total,
    0,
  );

  console.log('\nThe two numbers that make the table worth reading');
  const rowForActive = all.items.find((row) => row.id === active.id)!;
  check(
    'studentCount matches the fixtures',
    rowForActive.studentCount,
    MOCK_STUDENTS.filter((s) => s.agency_id === active.id).length,
  );
  check(
    'activeApplicationCount never exceeds the student count',
    rowForActive.activeApplicationCount <= rowForActive.studentCount,
    true,
  );
  check(
    'lastActivityAt is an ISO timestamp or null, never a placeholder',
    rowForActive.lastActivityAt === null ||
      !Number.isNaN(Date.parse(rowForActive.lastActivityAt)),
    true,
  );

  console.log('\nSearch, filter and sort');
  check(
    'search matches the trading name',
    (await repos.partners.list(admin, { search: active.name.slice(0, 5), pageSize: 100 })).items
      .some((row) => row.id === active.id),
    true,
  );
  check(
    'and the legal name, which is what the contract says',
    (await repos.partners.list(admin, { search: active.legal_name, pageSize: 100 })).items
      .map((row) => row.id),
    [active.id],
  );
  check(
    'search that matches nothing returns nothing rather than everything',
    (await repos.partners.list(admin, { search: 'zzz-no-such-agency', pageSize: 100 })).total,
    0,
  );
  check(
    'the status filter narrows',
    (await repos.partners.list(admin, { status: 'active', pageSize: 100 })).items
      .every((row) => row.status === 'active'),
    true,
  );
  check(
    'the country filter narrows',
    (await repos.partners.list(admin, { country: active.country, pageSize: 100 })).items
      .every((row) => row.country === active.country),
    true,
  );
  const byName = await repos.partners.list(admin, { sort: 'name', pageSize: 100 });
  check(
    'name order is alphabetical',
    byName.items.map((row) => row.name),
    [...byName.items.map((row) => row.name)].sort((a, b) => a.localeCompare(b)),
  );
  const byStudents = await repos.partners.list(admin, { sort: 'students', pageSize: 100 });
  check(
    'busiest-first order is descending',
    byStudents.items.every(
      (row, index) => index === 0 || byStudents.items[index - 1]!.studentCount >= row.studentCount,
    ),
    true,
  );

  console.log('\nNo commercial terms on a list projection');
  // `commission_rate` IS on the mock row (the fixture is the raw table row), so
  // what matters is that no SCREEN reads it from here — the projection type
  // omits it and the accessor is the only sanctioned path. The assertion that
  // bites is the accessor one below.
  check(
    'countries() reports what the catalogue holds, deduplicated',
    await repos.partners.countries(admin),
    [...new Set(MOCK_AGENCIES.map((a) => a.country))].sort(),
  );

  /* ---- reading one agency ------------------------------------------------ */
  console.log('\nReading one agency');
  check('an admin can read any agency', (await repos.partners.getById(admin, active.id))?.id, active.id);
  check('a partner can read its own', (await repos.partners.getById(partnerA, active.id))?.id, active.id);
  check(
    "a partner cannot read another agency — indistinguishable from nonexistent",
    await repos.partners.getById(partnerA, otherActive.id),
    null,
  );

  console.log('\nA suspended or pending agency reads nothing, not even itself');
  // This mirrors `agencies_select_own`, which is gated on `is_active_partner()`
  // and therefore on `status = 'active'`. The mock used to filter on id alone,
  // which made it strictly more permissive than the database.
  check('its own row is hidden', await repos.partners.getById(partnerPending, pendingAgency.id), null);
  check('listAgencies is empty', (await repos.partners.listAgencies(partnerPending)).length, 0);
  check('count is zero', await repos.partners.count(partnerPending), 0);

  /* ---- statistics -------------------------------------------------------- */
  console.log('\nStatistics come from the same records as every other screen');
  const stats = (await repos.partners.stats(admin, active.id))!;
  check(
    'students matches the roster',
    stats.students,
    MOCK_STUDENTS.filter((s) => s.agency_id === active.id).length,
  );
  check(
    'every stage is present, including the zeros',
    Object.keys(stats.applicationsByStage).length,
    9,
  );
  check(
    'the stage totals equal the agency application count',
    Object.values(stats.applicationsByStage).reduce((sum, n) => sum + n, 0),
    (await repos.applications.list(admin, { agencyId: active.id, pageSize: 1000 })).total,
  );
  check('pending documents is a number', Number.isInteger(stats.documentsPending), true);

  console.log('\nCounts are an inference channel and are scoped like rows');
  check(
    "a partner cannot learn another agency's totals",
    await repos.partners.stats(partnerA, otherActive.id),
    null,
  );
  check('but can read its own', (await repos.partners.stats(partnerA, active.id))?.students, stats.students);
  check(
    'a suspended agency cannot read even its own totals',
    await repos.partners.stats(partnerPending, pendingAgency.id),
    null,
  );

  /* ---- commission -------------------------------------------------------- */
  console.log('\nCommission is admin-only, including from the agency that owns it');
  check('an admin reads it', await repos.partners.commissionRate(admin, active.id), active.commission_rate);
  check(
    'the partner who owns the row cannot',
    await repos.partners.commissionRate(partnerA, active.id),
    null,
  );
  check(
    'and certainly not another agency',
    await repos.partners.commissionRate(partnerB, active.id),
    null,
  );

  /* ---- mutations --------------------------------------------------------- */
  console.log('\nCreating an agency');
  const created = await repos.partners.create(admin, INPUT);
  check('an admin can create one', created.ok, true);
  const createdId = created.id!;
  const fresh = (await repos.partners.getById(admin, createdId))!;
  check('the fields are stored', [fresh.name, fresh.legal_name, fresh.country],
    [INPUT.name, INPUT.legalName, INPUT.country]);
  // Creating a record and letting a company in are two decisions.
  check('a new agency starts PENDING, never active', fresh.status, 'pending');
  check('the commission is stored as a fraction', fresh.commission_rate, 0.075);
  check('a partner cannot create one', (await repos.partners.create(partnerA, INPUT)).error, 'forbidden');

  console.log('\nEditing an agency');
  const edit = await repos.partners.update(admin, createdId, { ...INPUT, name: 'Testbed Renamed' });
  check('an admin can edit', edit.ok, true);
  check('the change lands', (await repos.partners.getById(admin, createdId))?.name, 'Testbed Renamed');
  // `AgencyInput` has no `status` field, so editing cannot grant access even by
  // accident. This asserts the outcome, not the intention.
  check('editing does not change the status', (await repos.partners.getById(admin, createdId))?.status, 'pending');
  check('a partner cannot edit', (await repos.partners.update(partnerA, createdId, INPUT)).error, 'forbidden');
  check('editing an unknown agency is notFound', (await repos.partners.update(admin, 'no-such-id', INPUT)).error, 'notFound');

  console.log('\nStatus is the access switch');
  check('an admin can activate', (await repos.partners.setStatus(admin, createdId, 'active')).ok, true);
  check('and the agency is now active', (await repos.partners.getById(admin, createdId))?.status, 'active');
  check(
    'activating an already-active agency is refused rather than silently succeeding',
    (await repos.partners.setStatus(admin, createdId, 'active')).error,
    'alreadyInStatus',
  );
  check('an admin can suspend', (await repos.partners.setStatus(admin, createdId, 'suspended')).ok, true);

  // The whole point of the status column: a suspended agency's users read
  // nothing, because `is_active_partner()` is false for them.
  const suspendedCtx: RepositoryContext = { role: 'partner', agencyId: createdId };
  check(
    'a suspended agency sees no students',
    (await repos.students.list(suspendedCtx, { page: 1, pageSize: 100 })).total,
    0,
  );
  check(
    'and no applications',
    (await repos.applications.list(suspendedCtx, { page: 1, pageSize: 100 })).total,
    0,
  );
  check('and cannot even read its own agency row', await repos.partners.getById(suspendedCtx, createdId), null);

  check('a partner cannot change any status', (await repos.partners.setStatus(partnerA, createdId, 'active')).error, 'forbidden');
  check(
    'and cannot activate its own agency',
    (await repos.partners.setStatus(suspendedCtx, createdId, 'active')).error,
    'forbidden',
  );

  console.log('\nThere is no delete, by construction');
  check(
    'the contract exposes no removal method',
    Object.keys(repos.partners).filter((key) => /delete|remove|destroy/i.test(key)),
    [],
  );

  /* ---- i18n -------------------------------------------------------------- */
  //
  // Every message key these screens render, resolved through the same ICU
  // translator next-intl uses, in all four locales. A key that is missing,
  // misspelled or untranslated fails here rather than appearing as
  // `admin.agencies.transition.suspended.cta` on somebody's screen.
  //
  console.log('\nNo raw key reaches the partner screens');

  const KEYS = [
    'title', 'subtitle', 'searchPlaceholder', 'add', 'edit', 'backToList',
    'emptyTitle', 'emptyBody', 'neverActive', 'noApplication', 'contractUnsigned',
    'createTitle', 'createHelp', 'createCta', 'createPendingNotice',
    'editTitle', 'editHelp', 'saveChanges',
    'viewAllStudents', 'viewAllApplications',
    'emptyStudentsTitle', 'emptyStudentsBody',
    'emptyApplicationsTitle', 'emptyApplicationsBody', 'noDeleteNotice',
    ...['agency', 'country', 'status', 'students', 'activeApplications', 'lastActivity']
      .map((k) => `columns.${k}`),
    ...['pending', 'active', 'suspended'].map((k) => `status.${k}`),
    'filters.allStatuses', 'filters.allCountries', 'filters.sort',
    ...['name', 'newest', 'students'].map((k) => `filters.sortBy.${k}`),
    ...['students', 'inReview', 'admitted', 'documentsPending'].map((k) => `kpi.${k}`),
    'sections.students', 'sections.applications',
    ...['name', 'legalName', 'legalNameHint', 'country', 'countryHint', 'commission',
      'commissionHint', 'contactEmail', 'contactPhone', 'contractSignedAt', 'contractHint',
      'created', 'reference'].map((k) => `fields.${k}`),
    'accessNotice.pending', 'accessNotice.suspended',
    ...['active', 'suspended', 'pending'].flatMap((s) => [
      `transition.${s}.action`,
      `transition.${s}.title`,
      `transition.${s}.cta`,
    ]),
    ...['invalidInput', 'forbidden', 'notFound', 'duplicateName', 'alreadyInStatus', 'unknown']
      .map((k) => `errors.${k}`),
  ];

  for (const locale of locales) {
    const messages = JSON.parse(readFileSync(`messages/${locale}.json`, 'utf8'));
    const missing: string[] = [];
    const translate = createTranslator({
      locale,
      messages,
      namespace: 'admin.agencies',
      onError: (error) => missing.push(String(error.message ?? error)),
    });

    const rendered = KEYS.map((key) => translate(key));
    // The confirmation dialogs name the agency; a locale that dropped the
    // placeholder would ask "suspend this agency?" without saying which.
    const withAgency = ['active', 'suspended', 'pending'].map((s) =>
      translate(`transition.${s}.description`, { agency: 'Atlas Study Group' }),
    );

    check(`${locale}: no missing message`, missing, []);
    check(
      `${locale}: no raw key reaches the output`,
      [...rendered, ...withAgency].filter((value) => /^admin\.agencies\./.test(value)),
      [],
    );
    check(
      `${locale}: the confirmation names the agency`,
      withAgency.every((value) => value.includes('Atlas Study Group')),
      true,
    );
  }

  console.log(`\n  passed=${pass} failed=${fail}`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
