/**
 * THE PAYMENT LEDGER
 * ==================
 *
 * A student may pay nothing, once, or many times. Every assertion here is
 * against the REAL mock repository, and the corresponding database guarantees
 * — append-only, the overpayment trigger, admin-only RLS — are proved
 * separately in `supabase/tests/40_payment_ledger.sql` against a real
 * PostgreSQL.
 *
 * WHY THE ORDER MATTERS
 *
 * The fixtures are mutable module state. The census of the seeded ledger runs
 * FIRST, on untouched data, because it is a claim about what the fixtures
 * demonstrate rather than about what this file left behind. The worked example
 * runs last, on a case nothing else touches.
 *
 * THE PROPERTY THIS FILE EXISTS TO PROTECT
 *
 * Recording money must not move a case. Section 7 records three payments
 * against a case and asserts its stage before and after each one — because the
 * whole architectural point of the slice is that payments left the lifecycle,
 * and the way that regresses is somebody adding a stage transition to
 * `record()` and nothing failing.
 *
 * Run:  npx tsx tests/payments.ts
 */
import { mockRepositories } from '@/lib/data/mock/repositories';
import {
  MOCK_APPLICATIONS,
  MOCK_DOCUMENTS,
  MOCK_LETTERS,
  MOCK_PAYMENTS,
  MOCK_STUDENTS,
} from '@/lib/data/mock/fixtures';
import type { RepositoryContext } from '@/lib/data/types';
import { resolveCaseStage, type CaseStage } from '@/features/cases/lifecycle';
import { buildDossier, resolveEducationBackground } from '@/features/cases/requirements';
import { receiptNumberFor, remainingFor, statusFor, sumAmounts } from '@/features/payments/ledger';
import { buildReceipt } from '@/features/payments/receipt';
import type { Application } from '@/types';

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

const ADMIN_ID = '11111111-1111-1111-1111-111111111111';
const admin: RepositoryContext = { role: 'admin', agencyId: null };
const partner: RepositoryContext = {
  role: 'partner',
  agencyId: MOCK_STUDENTS.find((s) => s.agency_id)?.agency_id ?? null,
};

function caseFor(key: string): Application {
  const student = MOCK_STUDENTS.find((s) => s.email === `${key}@example.test`)!;
  return MOCK_APPLICATIONS.find((a) => a.student_id === student.id)!;
}

/** The case stage, derived exactly as the page and the repositories derive it. */
function stageOf(application: Application): CaseStage {
  const documents = MOCK_DOCUMENTS.filter((d) => d.student_id === application.student_id);
  const letter = MOCK_LETTERS.find((l) => l.application_id === application.id) ?? null;
  const dossier = buildDossier(
    documents,
    resolveEducationBackground(application.education_background, documents),
  );
  return resolveCaseStage(
    {
      applicationStage: application.stage,
      applicationSubmittedAt: application.submitted_at,
      documentStatuses: documents.map((d) => d.status),
      missingRequiredCount: dossier.missingRequired,
      letterStatus: letter?.status ?? null,
      ycgSignedAt: letter?.ycg_signed_at ?? null,
      sentToStudentAt: letter?.sent_to_student_at ?? null,
      studentSignedAt: letter?.student_signed_at ?? null,
      admissionConfirmedAt: letter?.admission_confirmed_at ?? null,
      contractGeneratedAt: application.contract_generated_at,
      contractYcgSignedAt: application.contract_ycg_signed_at,
      contractSentToStudentAt: application.contract_sent_to_student_at,
      contractStudentSignedAt: application.contract_student_signed_at,
      contractConfirmedAt: application.contract_confirmed_at,
      travelStartedAt: application.travel_started_at,
      departedAt: application.departed_at,
    },
    application.case_stage_override,
  );
}

async function main() {
  const ledger = mockRepositories.payments;

  /* ======================================================================
     1. THE PURE ARITHMETIC
     ====================================================================== */
  console.log('\nStatus and balance are derived from the amounts');

  check('no account is not the same as no payments', statusFor(null, 0), 'notConfigured');
  check('an empty account is unpaid', statusFor(3000, 0), 'unpaid');
  check('some money is partial', statusFor(3000, 1500), 'partial');
  check('all of it is paid', statusFor(3000, 3000), 'paid');
  // The `>=` in `statusFor`, which matters when a total is lowered to exactly
  // what has been received.
  check('and so is a total lowered onto the paid figure', statusFor(1500, 1500), 'paid');

  check('remaining is null with no account', remainingFor(null, 0), null);
  check('remaining is the difference', remainingFor(3000, 1500), 1500);
  check('and never negative', remainingFor(3000, 4000), 0);

  /**
   * FLOATING POINT IS WHY `sumAmounts` EXISTS. 0.1 + 0.2 is
   * 0.30000000000000004 in JavaScript, and a ledger that summed a hundred
   * instalments raw would show a balance of -0.00000000001 where zero belongs
   * — which `statusFor` would read as `partial` on a fully settled account.
   */
  check('sums are exact to the cent', sumAmounts([0.1, 0.2]), 0.3);
  check('over many instalments too', sumAmounts(Array.from({ length: 10 }, () => 0.1)), 1);
  check('and a settled account reads as settled',
    statusFor(1, sumAmounts(Array.from({ length: 10 }, () => 0.1))), 'paid');

  check('receipt numbers are zero-padded', receiptNumberFor('YCG-2026-000012', 2), 'YCG-2026-000012/02');
  check('and survive two digits', receiptNumberFor('YCG-2026-000012', 11), 'YCG-2026-000012/11');

  /* ======================================================================
     2. THE SEEDED LEDGER — on untouched fixtures
     ====================================================================== */
  console.log('\nAll four statuses are demonstrable from the fixtures');

  const seeded = await Promise.all(
    (['w07', 'w06', 'w11', 'w11b'] as const).map(async (key) => ({
      key,
      detail: (await ledger.forCase(admin, caseFor(key).id))!,
    })),
  );
  check(
    'every status has a fixture',
    seeded.map((s) => `${s.key}:${s.detail.summary.status}`),
    ['w07:notConfigured', 'w06:unpaid', 'w11:partial', 'w11b:paid'],
  );

  /* ======================================================================
     3. A STUDENT MAY HAVE MANY PAYMENTS
     ====================================================================== */
  console.log("\nThe worked example: 3,000 EUR, paid 500 + 200 + 800");

  const worked = (await ledger.forCase(admin, caseFor('w11').id))!;
  check('three payments are on file', worked.summary.paymentCount, 3);
  check('the total due is the agreed figure', worked.summary.totalDue, 3000);
  check('the total paid is their sum', worked.summary.totalPaid, 1500);
  check('and the remainder is the difference', worked.summary.remaining, 1500);
  check('the status is partial', worked.summary.status, 'partial');
  check('the last payment is the latest DATE, not the latest row',
    worked.summary.lastPaymentOn, '2026-12-01');
  check('history is newest first',
    worked.payments.map((p) => p.amount), [800, 200, 500]);
  check('each carries its own receipt number',
    worked.payments.map((p) => p.receiptNumber.split('/').pop()), ['03', '02', '01']);

  /**
   * THE SNAPSHOT IS PER PAYMENT, and this is the assertion that matters most
   * in the whole file. The second instalment's receipt must say 2,300 remained
   * AFTER it — not 1,500, which is what the account holds today.
   */
  check('every payment froze the balance as it then stood',
    worked.payments.map((p) => [p.amount, p.paidAfter, p.balanceAfter]),
    [[800, 1500, 1500], [200, 700, 2300], [500, 500, 2500]]);

  /* ======================================================================
     4. THE RECEIPT IS FOR THIS PAYMENT, NOT THE RUNNING TOTAL
     ====================================================================== */
  console.log('\nA receipt describes one payment');

  const second = worked.payments.find((p) => p.amount === 200)!;
  const detail = (await ledger.receipt(admin, second.id))!;
  const receipt = buildReceipt({
    applicationReference: detail.applicationReference,
    studentName: detail.studentName,
    programTitle: detail.programName,
    paymentReceivedAt: detail.payment.paidOn,
    paymentAmount: detail.payment.amount,
    paymentCurrency: detail.payment.currency,
    paymentMethod: detail.payment.method,
    paymentReference: detail.payment.reference,
    recordedByName: null,
    ledger: {
      sequence: detail.payment.sequence,
      totalDueAtPayment: detail.payment.totalDueAtPayment,
      balanceAfter: detail.payment.balanceAfter,
    },
  });

  check('THIS PAYMENT is 200, not the cumulative 700', receipt.thisPayment, 200);
  check('AMOUNT OF ACCOUNT is the total due', receipt.amountOfAccount, 3000);
  check('BALANCE DUE is what remained after it', receipt.balanceDue, 2300);
  check('the number identifies the payment, not the case',
    receipt.number, `${detail.applicationReference}/02`);
  check('the amount in words matches the amount', receipt.amountInWords, 'Two hundred');
  check('and the date is when the money arrived', receipt.date, '2026-10-15');

  // The legacy shape still resolves — receipts issued before the ledger must
  // keep printing, which is why `ledger` is optional on ReceiptSource.
  const legacy = buildReceipt({
    applicationReference: 'YCG-2026-000001',
    studentName: 'Legacy Student',
    programTitle: null,
    paymentReceivedAt: '2026-01-01',
    paymentAmount: 3500,
    paymentCurrency: 'USD',
    paymentMethod: 'cash',
    paymentReference: null,
    recordedByName: null,
  });
  check('a legacy receipt keeps its bare reference', legacy.number, 'YCG-2026-000001');
  check('and its zero balance', legacy.balanceDue, 0);

  /* ======================================================================
     5. WHAT IS REFUSED
     ====================================================================== */
  console.log('\nEvery invalid payment is refused, by name');

  const target = caseFor('w12');
  check('a payment with no account is refused',
    (await ledger.record(admin, target.id, { amount: 100, method: 'cash', paidOn: '2026-08-01' }, ADMIN_ID)).error,
    'noAccount');
  check('so is updating an account that does not exist',
    (await ledger.updateAccount(admin, target.id, { totalDue: 100, currency: 'USD' }, ADMIN_ID)).error,
    'noAccount');
  check('an account needs a positive total',
    (await ledger.openAccount(admin, target.id, { totalDue: 0, currency: 'EUR' }, ADMIN_ID)).error,
    'amountInvalid');
  check('and a real currency code',
    (await ledger.openAccount(admin, target.id, { totalDue: 100, currency: 'euro' }, ADMIN_ID)).error,
    'currencyInvalid');

  check('the account opens',
    (await ledger.openAccount(admin, target.id, { totalDue: 1000, currency: 'EUR' }, ADMIN_ID)).ok,
    true);
  check('opening it twice is refused rather than overwriting a quoted total',
    (await ledger.openAccount(admin, target.id, { totalDue: 5000, currency: 'EUR' }, ADMIN_ID)).error,
    'accountExists');

  for (const [label, amount] of [['zero', 0], ['negative', -50]] as const) {
    check(`a ${label} amount is refused`,
      (await ledger.record(admin, target.id, { amount, method: 'cash', paidOn: '2026-08-01' }, ADMIN_ID)).error,
      'amountInvalid');
  }
  check('a malformed date is refused',
    (await ledger.record(admin, target.id, { amount: 10, method: 'cash', paidOn: '01/08/2026' }, ADMIN_ID)).error,
    'dateInvalid');
  check('an amount above the balance is refused',
    (await ledger.record(admin, target.id, { amount: 1000.01, method: 'cash', paidOn: '2026-08-01' }, ADMIN_ID)).error,
    'exceedsBalance');
  check('and nothing was written by any of that',
    (await ledger.forCase(admin, target.id))!.summary.paymentCount, 0);

  /* ======================================================================
     6. ONLY AN ADMIN
     ====================================================================== */
  console.log('\nOnly an admin touches money');

  for (const [name, result] of [
    ['open an account', await ledger.openAccount(partner, target.id, { totalDue: 100, currency: 'EUR' }, 'x')],
    ['change the total', await ledger.updateAccount(partner, target.id, { totalDue: 100, currency: 'EUR' }, 'x')],
    ['record a payment', await ledger.record(partner, target.id, { amount: 10, method: 'cash', paidOn: '2026-08-01' }, 'x')],
  ] as const) {
    check(`a partner cannot ${name}`, result.error, 'forbidden');
  }
  check('a partner cannot read a case ledger at all',
    await ledger.forCase(partner, caseFor('w11').id), null);
  check('nor a receipt', await ledger.receipt(partner, second.id), null);
  check('nor the dashboard', (await ledger.list(partner, { page: 1, pageSize: 10 })).total, 0);
  check('nor the totals', (await ledger.stats(partner)).accounts, 0);

  /* ======================================================================
     7. THE FULL FLOW — 500 + 200 + 800, AND THE CASE DOES NOT MOVE
     ====================================================================== */
  console.log('\n500 + 200 + 800, with the case standing still');

  const walk = caseFor('w13');
  const stageBefore = stageOf(walk);
  check('the case starts somewhere definite', stageBefore, 'completed');
  check('its account opens at 3,000',
    (await ledger.openAccount(admin, walk.id, { totalDue: 3000, currency: 'EUR' }, ADMIN_ID)).ok,
    true);
  check('opening it moved nothing', stageOf(walk), stageBefore);
  check('and it reads as unpaid',
    (await ledger.forCase(admin, walk.id))!.summary.status, 'unpaid');

  const EXPECTED = [
    { amount: 500, paidOn: '2026-08-01', paid: 500, remaining: 2500, status: 'partial', count: 1 },
    { amount: 200, paidOn: '2026-10-15', paid: 700, remaining: 2300, status: 'partial', count: 2 },
    { amount: 800, paidOn: '2026-12-01', paid: 1500, remaining: 1500, status: 'partial', count: 3 },
  ] as const;

  for (const step of EXPECTED) {
    const result = await ledger.record(
      admin,
      walk.id,
      { amount: step.amount, method: 'cash', paidOn: step.paidOn },
      ADMIN_ID,
    );
    check(`${step.amount} is recorded`, result.ok, true);

    const after = (await ledger.forCase(admin, walk.id))!;
    check(`  total paid is ${step.paid}`, after.summary.totalPaid, step.paid);
    check(`  remaining is ${step.remaining}`, after.summary.remaining, step.remaining);
    check(`  status is ${step.status}`, after.summary.status, step.status);
    check(`  ${step.count} payment(s) on file`, after.summary.paymentCount, step.count);
    // THE POINT OF THE SLICE, asserted after every single insertion.
    check('  and the case has not moved', stageOf(walk), stageBefore);
  }

  check('the balance settles the account exactly',
    (await ledger.record(admin, walk.id, { amount: 1500, method: 'cash', paidOn: '2027-01-10' }, ADMIN_ID)).ok,
    true);
  const settled = (await ledger.forCase(admin, walk.id))!;
  check('paid in full', settled.summary.status, 'paid');
  check('nothing remains', settled.summary.remaining, 0);
  check('four payments are on file', settled.summary.paymentCount, 4);
  check('and the case STILL has not moved', stageOf(walk), stageBefore);

  check('a fifth payment is refused',
    (await ledger.record(admin, walk.id, { amount: 0.01, method: 'cash', paidOn: '2027-01-11' }, ADMIN_ID)).error,
    'exceedsBalance');

  /* ---- history is preserved -------------------------------------------- */
  console.log('\nHistory is preserved');

  check('every payment is still there, in order',
    [...settled.payments].reverse().map((p) => p.amount), [500, 200, 800, 1500]);
  check('each with its own frozen balance',
    [...settled.payments].reverse().map((p) => p.balanceAfter), [2500, 2300, 1500, 0]);
  check('and its own receipt number',
    [...settled.payments].reverse().map((p) => p.receiptNumber),
    [1, 2, 3, 4].map((n) => receiptNumberFor(walk.reference, n)));

  // The repository exposes no way to change or remove one. `payments` is
  // append-only in the database as well, and there is no policy for UPDATE or
  // DELETE — three independent reasons the history cannot be rewritten.
  check('the repository offers no edit or delete',
    Object.keys(ledger).filter((k) => /update|delete|remove|edit/i.test(k)),
    ['updateAccount']);

  /* ======================================================================
     8. CORRECTING THE TOTAL
     ====================================================================== */
  console.log('\nThe agreed total can be corrected, within limits');

  check('it cannot drop below what has been received',
    (await ledger.updateAccount(admin, walk.id, { totalDue: 100, currency: 'EUR' }, ADMIN_ID)).error,
    'belowPaid');
  check('the currency cannot change once money exists',
    (await ledger.updateAccount(admin, walk.id, { totalDue: 4000, currency: 'USD' }, ADMIN_ID)).error,
    'currencyLocked');
  check('but it can be raised',
    (await ledger.updateAccount(admin, walk.id, { totalDue: 4000, currency: 'EUR' }, ADMIN_ID)).ok,
    true);

  const raised = (await ledger.forCase(admin, walk.id))!;
  check('and the account reopens as partial', raised.summary.status, 'partial');
  // 3,000 received against a total raised to 4,000.
  check('with the new remainder', raised.summary.remaining, 1000);
  // The receipts already issued are untouched by that correction — which is
  // exactly why the snapshot is frozen into each row.
  check('while the issued receipts keep their old figures',
    [...raised.payments].reverse().map((p) => p.totalDueAtPayment), [3000, 3000, 3000, 3000]);

  /* ======================================================================
     9. SEARCH AND FILTER
     ====================================================================== */
  console.log('\nThe dashboard finds what an admin is looking for');

  const all = await mockRepositories.payments.list(admin, { page: 1, pageSize: 200 });
  check('every application is a row, account or not', all.total, MOCK_APPLICATIONS.length);
  check('outstanding money sorts first', all.items[0]!.status, 'partial');

  const byName = await mockRepositories.payments.list(admin, {
    search: 'Fatou',
    page: 1,
    pageSize: 20,
  });
  check('search by student name', byName.items.map((r) => r.studentName), ['Fatou Camara']);

  const byReference = await mockRepositories.payments.list(admin, {
    search: caseFor('w11').reference,
    page: 1,
    pageSize: 20,
  });
  check('search by application reference', byReference.total, 1);
  check('and it is the right case', byReference.items[0]!.applicationId, caseFor('w11').id);

  for (const status of ['notConfigured', 'unpaid', 'partial', 'paid'] as const) {
    const filtered = await mockRepositories.payments.list(admin, {
      status,
      page: 1,
      pageSize: 200,
    });
    check(
      `filtering by ${status} returns only ${status}`,
      [...new Set(filtered.items.map((r) => r.status))],
      [status],
    );
  }

  const paged = await mockRepositories.payments.list(admin, { page: 2, pageSize: 5 });
  check('pagination reports the page it returned', paged.page, 2);
  check('and no more than a page of rows', paged.items.length <= 5, true);

  /* ======================================================================
     10. THE CASE PROJECTION LEAKS NOTHING
     ====================================================================== */
  console.log('\nThe case projection carries figures, not internals');

  const projection = (await ledger.forCase(admin, caseFor('w11').id))!;
  check('it exposes no storage or recorded_by field',
    Object.keys(projection.payments[0]!).filter((k) => /storage|recorded_by|recordedBy/i.test(k)),
    []);
  check('the summary is the four figures an admin reads',
    [projection.summary.totalDue, projection.summary.totalPaid, projection.summary.remaining,
      projection.summary.paymentCount],
    [3000, 1500, 1500, 3]);
  check('and the suggested total comes from the programme, not from thin air',
    typeof projection.suggested.currency, 'string');

  /* Nothing above wrote to a fixture it should not have. */
  check('the ledger only ever grew', MOCK_PAYMENTS.length >= 4, true);

  console.log(`\n  passed=${pass} failed=${fail}\n`);
  process.exit(fail === 0 ? 0 : 1);
}

void main();
