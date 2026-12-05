/**
 * SELECT LISTS MUST NOT DRIFT FROM THE SCHEMA
 * ===========================================
 *
 * The Supabase repositories name their columns explicitly rather than using
 * `select('*')`, for two good reasons: `passport_number` must stay out of list
 * views, and `agencies.commission_rate` is revoked at column level so asking
 * for it is error 42501, not an empty result.
 *
 * The cost of that choice is drift. A migration adds a column, the constant is
 * not updated, and every read silently returns `undefined` for it. That has
 * now happened twice:
 *
 *   · `agencies(*)` asked for a revoked column and took down every page that
 *     joined an agency with a 42501.
 *   · `LETTER_COLUMNS` predated the case-workflow migration and omitted all
 *     nine signature columns. Marking a letter signed by YCG wrote
 *     `ycg_signed_at` correctly and then never read it back, so the button
 *     stayed, the seal never appeared, and the only symptom was the action
 *     refusing with "already recorded".
 *
 * Both were invisible to every other test, because the mocks return whole
 * objects and only the Supabase path narrows them.
 *
 * This compares each constant against the schema in `src/types/database.ts`
 * and requires every omission to be DELIBERATE — listed below with a reason.
 *
 * Run:  npx tsx tests/supabase-columns.ts
 */
import { readFileSync } from 'node:fs';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) {
    pass += 1;
    console.log(`  PASS  ${name}`);
  } else {
    fail += 1;
    console.log(
      `  FAIL  ${name}\n        got  ${JSON.stringify(got)}\n        want ${JSON.stringify(want)}`,
    );
  }
}

const database = readFileSync('src/types/database.ts', 'utf8');
const repositories = readFileSync('src/lib/data/supabase/repositories.ts', 'utf8');

/** Column names on a table's `Row`, read out of the generated-compatible types. */
function schemaColumns(table: string): string[] {
  const block = new RegExp(`^      ${table}: \\{\\n        Row: \\{([\\s\\S]*?)\\n        \\};`, 'm');
  const match = database.match(block);
  if (!match) throw new Error(`no Row block for ${table}`);
  return [...match[1]!.matchAll(/^\s{10}(\w+)\??:/gm)].map((m) => m[1]!);
}

/** Columns named by a `const NAME = '...'` select list in the repositories. */
function selectedColumns(constant: string): string[] {
  const match = repositories.match(new RegExp(`const ${constant} =\\s*\\n?\\s*'([^']+)'`));
  if (!match) throw new Error(`no select list named ${constant}`);
  return match[1]!.split(',').map((c) => c.trim());
}

/**
 * Every omission has to be justified here. Adding a column to a migration and
 * not to its select list fails this test until somebody either selects it or
 * writes down why not.
 */
const CONTRACTS: { constant: string; table: string; omitted: Record<string, string> }[] = [
  {
    constant: 'STUDENT_LIST_COLUMNS',
    table: 'students',
    // The passport number is no longer a column here at all — it moved to
    // `student_identity`, an admin-only table. Column-level grants broke
    // `count(*)` and took every student page down with 42501.
    omitted: {},
  },
  { constant: 'DOCUMENT_COLUMNS', table: 'documents', omitted: {} },
  { constant: 'LETTER_COLUMNS', table: 'admission_letters', omitted: {} },
  {
    constant: 'AGENCY_COLUMNS',
    table: 'agencies',
    omitted: {
      commission_rate:
        'Revoked at column level from `authenticated`. Selecting it raises 42501 rather than returning null. Admins read it via agency_commission_rate().',
    },
  },
  {
    constant: 'PROGRAM_COLUMNS',
    table: 'programs',
    omitted: {
      slug: 'Public-site field; the admin catalogue reads it through its own select.',
      description: 'Long text, not needed by every program read.',
      created_at: 'Nothing renders it.',
    },
  },
];

console.log('\nSelect lists match the schema');

for (const { constant, table, omitted } of CONTRACTS) {
  const schema = schemaColumns(table);
  const selected = selectedColumns(constant);

  const unexplained = schema.filter((c) => !selected.includes(c) && !(c in omitted));
  check(`${constant}: every omission from ${table} is deliberate`, unexplained, []);

  // The reverse: a column that no longer exists would make PostgREST 400.
  const invented = selected.filter((c) => !schema.includes(c));
  check(`${constant}: names no column the schema lacks`, invented, []);
}

/* ---- the two regressions, asserted by name ------------------------------- */
console.log('\nThe specific columns that were missing');

const letterColumns = selectedColumns('LETTER_COLUMNS');
for (const column of [
  'ycg_signed_at',
  'ycg_signed_by',
  'sent_to_student_at',
  'student_signed_at',
  'signed_storage_path',
  'signed_file_name',
  'signed_mime_type',
  'admission_confirmed_at',
  'admission_confirmed_by',
]) {
  check(`LETTER_COLUMNS reads ${column}`, letterColumns.includes(column), true);
}

/* ---- the lifecycle reads, which are inline rather than named constants ---
   `deriveCaseStage` cannot see a column that was never selected: an omitted
   `contract_confirmed_at` would make every contracted case read back as
   `admission_confirmed` on the Supabase path only, with the mock still green.
   Both application select lists are asserted, not just one, because the list
   is duplicated in the file and can be updated one at a time.             */
console.log('\nBoth application lifecycle reads carry the contract');

const lifecycleSelects = [
  ...repositories.matchAll(/'id, student_id, stage, education_background[^']*'/g),
].map((m) => m[0]!);

check('there are exactly two of them', lifecycleSelects.length, 2);
for (const [i, list] of lifecycleSelects.entries()) {
  for (const column of [
    'contract_generated_at',
    'contract_ycg_signed_at',
    'contract_sent_to_student_at',
    'contract_student_signed_at',
    'contract_confirmed_at',
    'travel_started_at',
    'departed_at',
  ]) {
    check(`lifecycle select #${i + 1} reads ${column}`, list.includes(column), true);
  }
}

// And the columns exist on the table, so the select is not a 400 waiting to
// happen the first time a case reaches the contract.
for (const column of [
  'contract_generated_at',
  'contract_ycg_signed_at',
  'contract_ycg_signed_by',
  'contract_sent_to_student_at',
  'contract_student_signed_at',
  'contract_confirmed_at',
  'contract_confirmed_by',
]) {
  check(`applications declares ${column}`, schemaColumns('applications').includes(column), true);
}

/* The returned signed contract. Three columns, and the storage key must never
   appear in a client-facing projection — asserted in tests/contract-workflow.ts
   against the actual ContractDetail. Here the point is that the schema has
   them, so the repository's select is not a 400 waiting to happen. */
for (const column of ['contract_signed_storage_path', 'contract_signed_file_name',
  'contract_signed_mime_type']) {
  check(`applications declares ${column}`, schemaColumns('applications').includes(column), true);
}

// Deleting a student must take the contract objects with it, or they sit in
// `student-contracts` with nothing pointing at them. The letters and documents
// buckets are already handled; this is the third.
check(
  'deleting a student also removes the signed-contract objects',
  repositories.includes('storage.from(CONTRACTS_BUCKET).remove(contractPaths)'),
  true,
);

/* Payment survived the lifecycle change. It left CASE_PATH; it did not leave
   the schema, because receipts already issued are read from these columns. */
for (const column of ['payment_received_at', 'payment_amount', 'payment_currency',
  'payment_method', 'payment_reference', 'payment_recorded_by']) {
  check(`applications still declares ${column}`, schemaColumns('applications').includes(column), true);
}

check(
  'AGENCY_COLUMNS never asks for the revoked commission_rate',
  selectedColumns('AGENCY_COLUMNS').includes('commission_rate'),
  false,
);
check(
  'STUDENT_LIST_COLUMNS never carries passport_number',
  selectedColumns('STUDENT_LIST_COLUMNS').includes('passport_number'),
  false,
);
check(
  'and the schema no longer has the column to leak',
  schemaColumns('students').includes('passport_number'),
  false,
);

/* ---- and no wildcard sneaks back in -------------------------------------- */
console.log('\nNo wildcard selects on the column-restricted tables');
check(
  'nothing selects agencies(*)',
  repositories.includes('agencies(*)'),
  false,
);
check(
  "nothing calls .from('agencies').select('*')",
  /from\('agencies'\)\s*\.select\('\*'\)/.test(repositories),
  false,
);

console.log(`\n  passed=${pass} failed=${fail}\n`);
process.exit(fail === 0 ? 0 : 1);
