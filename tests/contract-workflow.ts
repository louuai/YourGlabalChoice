/**
 * THE ENROLMENT CONTRACT WORKFLOW
 * ===============================
 *
 * Drives a case through the whole contract — generate, YCG signs, sent,
 * student signs with a file, confirm — against the REAL mock repositories, and
 * tries every illegal move around it.
 *
 * WHAT COUNTS AS EVIDENCE HERE
 *
 * A refusal from the REPOSITORY, not a disabled button. Every "cannot" below
 * is a repository call that returned a named error while the records stayed
 * put, because the Server Action is reachable without the UI and the UI is the
 * only thing a hidden control protects. The third level — the database CHECK
 * and RLS — is proved separately in `supabase/tests/30_contract_workflow.sql`,
 * which runs against a real PostgreSQL.
 *
 * WHY THE ORDER OF THIS FILE MATTERS
 *
 * The fixtures are mutable module state. The guard cases run first, on
 * fixtures that already sit at each contract stage and that the happy path
 * never touches. The happy path runs last and walks ONE case from a confirmed
 * admission to travel preparation, one legal step at a time.
 *
 * Run:  npx tsx tests/contract-workflow.ts
 */
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { mockRepositories } from '@/lib/data/mock/repositories';
import { MOCK_APPLICATIONS, MOCK_DOCUMENTS, MOCK_LETTERS, MOCK_STUDENTS } from '@/lib/data/mock/fixtures';
import type { RepositoryContext, SignedContractUpload } from '@/lib/data/types';
import { resolveCaseStage, type CaseStage } from '@/features/cases/lifecycle';
import { buildDossier, resolveEducationBackground } from '@/features/cases/requirements';
import { CONTRACT_MAX_BYTES, CONTRACT_MIME_TYPES } from '@/features/contracts/schemas';
import { buildContractPdf, SOURCE_PAGE } from '@/features/contracts/export/pdf';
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

/** The case stage, derived exactly as the page and the repository derive it. */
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

/** A believable returned contract: a real PDF header and a real length. */
const SIGNED: SignedContractUpload = {
  fileName: 'signed-contract.pdf',
  mimeType: 'application/pdf',
  sizeBytes: 24_000,
  bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]),
};

async function main() {
  const repos = mockRepositories;
  const contracts = repos.contracts;

  /* ======================================================================
     1. THE CONTRACT CANNOT BE GENERATED BEFORE THE ADMISSION IS CONFIRMED
     ====================================================================== */
  console.log('\nA contract exists only after the admission is confirmed');

  // One fixture per stage BEFORE a confirmed admission. Every one is refused,
  // and none of them moves.
  for (const [key, stage] of [
    ['w06', 'admission_review'],
    ['w07', 'admitted'],
    ['w08', 'letter_generated'],
    ['w09', 'waiting_student_signature'],
    ['w10', 'student_signed'],
  ] as const) {
    const early = caseFor(key);
    check(`${key} is at ${stage}`, stageOf(early), stage);
    check(
      `a contract cannot be generated at ${stage}`,
      (await contracts.generateForCase(admin, early.id, ADMIN_ID)).error,
      'invalidTransition',
    );
    check(`and ${key} did not move`, stageOf(early), stage);
    check(`nor did it acquire a date`, early.contract_generated_at, null);
  }

  /* ======================================================================
     2. NO STEP MAY SKIP ITS PREDECESSOR
     ====================================================================== */
  console.log('\nNo contract step may skip its predecessor');

  // w11 has a confirmed admission and no contract at all.
  const fresh = caseFor('w11');
  check('w11 is at admission_confirmed', stageOf(fresh), 'admission_confirmed');
  check(
    'YCG cannot sign a contract that does not exist',
    (await contracts.signByYcg(admin, fresh.id, ADMIN_ID)).error,
    'contractNotGenerated',
  );
  check(
    'it cannot be marked sent either',
    (await contracts.markSentToStudent(admin, fresh.id, ADMIN_ID)).error,
    'notSignedByYcg',
  );
  check(
    'a student signature cannot be recorded',
    (await contracts.recordStudentSignature(admin, fresh.id, SIGNED, ADMIN_ID)).error,
    'notSignedByYcg',
  );
  check(
    'and nothing can be confirmed',
    (await contracts.confirmContract(admin, fresh.id, ADMIN_ID)).error,
    'notSignedByYcg',
  );
  check('w11 still has no contract', fresh.contract_generated_at, null);

  // w11c is generated but unsigned.
  const generated = caseFor('w11c');
  check('w11c is at contract_generated', stageOf(generated), 'contract_generated');
  check(
    'a generated contract cannot be sent before YCG signs',
    (await contracts.markSentToStudent(admin, generated.id, ADMIN_ID)).error,
    'notSignedByYcg',
  );
  check(
    'generating it twice is refused',
    (await contracts.generateForCase(admin, generated.id, ADMIN_ID)).error,
    'alreadyGenerated',
  );

  // w11d is YCG-signed but not sent.
  const ycgSigned = caseFor('w11d');
  check('w11d is at contract_ycg_signed', stageOf(ycgSigned), 'contract_ycg_signed');
  check(
    'the student cannot sign one that never left YCG',
    (await contracts.recordStudentSignature(admin, ycgSigned.id, SIGNED, ADMIN_ID)).error,
    'notSentToStudent',
  );
  check(
    'YCG cannot sign it twice',
    (await contracts.signByYcg(admin, ycgSigned.id, ADMIN_ID)).error,
    'alreadySigned',
  );

  // w11e is sent but not signed back.
  const sent = caseFor('w11e');
  check('w11e is at contract_sent_to_student', stageOf(sent), 'contract_sent_to_student');
  check(
    'it cannot be confirmed before the student signs',
    (await contracts.confirmContract(admin, sent.id, ADMIN_ID)).error,
    'notSignedByStudent',
  );
  check(
    'and it cannot be marked sent twice',
    (await contracts.markSentToStudent(admin, sent.id, ADMIN_ID)).error,
    'alreadySent',
  );

  // w11f is student-signed and awaiting confirmation.
  const studentSigned = caseFor('w11f');
  check('w11f is at contract_student_signed', stageOf(studentSigned), 'contract_student_signed');
  check(
    'the student cannot sign twice',
    (await contracts.recordStudentSignature(admin, studentSigned.id, SIGNED, ADMIN_ID)).error,
    'alreadySigned',
  );

  // w11b is confirmed.
  const confirmed = caseFor('w11b');
  check('w11b is at contract_confirmed', stageOf(confirmed), 'contract_confirmed');
  check(
    'a confirmed contract cannot be confirmed again',
    (await contracts.confirmContract(admin, confirmed.id, ADMIN_ID)).error,
    'alreadyConfirmed',
  );
  check(
    'nor generated again',
    (await contracts.generateForCase(admin, confirmed.id, ADMIN_ID)).error,
    'alreadyGenerated',
  );

  /* ======================================================================
     3. THE STUDENT SIGNATURE NEEDS A REAL, SUPPORTED FILE
     ====================================================================== */
  console.log('\nA recorded student signature needs the document with it');

  check(
    'an unsupported type is refused',
    (
      await contracts.recordStudentSignature(
        admin,
        sent.id,
        { ...SIGNED, mimeType: 'application/x-msdownload', fileName: 'contract.exe' },
        ADMIN_ID,
      )
    ).error,
    'unsupportedFileType',
  );
  check('and the case did not move', stageOf(sent), 'contract_sent_to_student');

  // The Server Action refuses an empty File before the repository is reached;
  // the repository's own equivalent is "no bytes at all", which the Supabase
  // implementation returns `storageUnavailable` for. The MOCK has no bucket,
  // so it accepts a null-bytes upload and records the name and type — the
  // documented, honest difference. Asserted so the difference is deliberate
  // rather than discovered.
  const actionSource = readFileSync('src/features/contracts/server/actions.ts', 'utf8');
  check(
    'the action refuses a missing or zero-byte file',
    actionSource.includes('!(file instanceof File) || file.size === 0'),
    true,
  );
  check(
    'and names it rather than reporting a generic failure',
    actionSource.includes("'crm.errors.signedContractMissing'"),
    true,
  );
  check(
    'the size limit is the bucket limit, not a second number',
    CONTRACT_MAX_BYTES,
    20 * 1024 * 1024,
  );
  check(
    'and the accepted types are exactly the four the schema allows',
    [...CONTRACT_MIME_TYPES],
    ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
  );

  /* ======================================================================
     4. ONLY AN ADMIN DRIVES THE CONTRACT
     ====================================================================== */
  console.log('\nOnly an admin drives the contract');

  for (const [name, result] of [
    ['generate', await contracts.generateForCase(partner, fresh.id, 'x')],
    ['sign for YCG', await contracts.signByYcg(partner, generated.id, 'x')],
    ['mark sent', await contracts.markSentToStudent(partner, ycgSigned.id, 'x')],
    ['record a signature', await contracts.recordStudentSignature(partner, sent.id, SIGNED, 'x')],
    ['confirm', await contracts.confirmContract(partner, studentSigned.id, 'x')],
  ] as const) {
    check(`a partner cannot ${name}`, result.error, 'forbidden');
  }
  check('and no case moved', stageOf(sent), 'contract_sent_to_student');

  /* ======================================================================
     5. TRAVEL IS GATED ON THE CONFIRMED CONTRACT
     ====================================================================== */
  console.log('\nTravel cannot begin before the contract is confirmed');

  for (const [key, application] of [
    ['w11', fresh],
    ['w11c', generated],
    ['w11d', ycgSigned],
    ['w11e', sent],
    ['w11f', studentSigned],
  ] as const) {
    check(
      `${key} cannot open travel preparation`,
      (await repos.applications.advanceTravel(admin, application.id, 'start_preparation', ADMIN_ID))
        .error,
      'invalidTransition',
    );
  }

  /* ======================================================================
     6. THE HAPPY PATH, ONE LEGAL STEP AT A TIME
     ====================================================================== */
  console.log('\nThe full contract, from a confirmed admission to travel');

  // w11 is the untouched confirmed-admission case; every refusal above left it
  // exactly where it started.
  const target = fresh;
  check('the walk starts at admission_confirmed', stageOf(target), 'admission_confirmed');

  check('the contract is generated', (await contracts.generateForCase(admin, target.id, ADMIN_ID)).ok, true);
  check('the stage follows', stageOf(target), 'contract_generated');
  check('and it carries a date', typeof target.contract_generated_at, 'string');

  check('YCG signs it', (await contracts.signByYcg(admin, target.id, ADMIN_ID)).ok, true);
  check('the stage follows', stageOf(target), 'contract_ycg_signed');
  check('and the signing admin is recorded', target.contract_ycg_signed_by, ADMIN_ID);

  check('it is marked sent', (await contracts.markSentToStudent(admin, target.id, ADMIN_ID)).ok, true);
  check('the stage follows', stageOf(target), 'contract_sent_to_student');

  check(
    'the returned signed contract is recorded',
    (await contracts.recordStudentSignature(admin, target.id, SIGNED, ADMIN_ID)).ok,
    true,
  );
  check('the stage follows', stageOf(target), 'contract_student_signed');
  check('the file name is preserved', target.contract_signed_file_name, SIGNED.fileName);
  check('the mime type is preserved', target.contract_signed_mime_type, SIGNED.mimeType);
  check(
    'a storage key exists, as the DB constraint requires',
    typeof target.contract_signed_storage_path,
    'string',
  );
  check(
    'but no URL is handed out, because there is no object behind it',
    await contracts.signedContractUrl(admin, target.id),
    null,
  );

  check('the contract is confirmed', (await contracts.confirmContract(admin, target.id, ADMIN_ID)).ok, true);
  check('the stage follows', stageOf(target), 'contract_confirmed');
  check('and the confirming admin is recorded', target.contract_confirmed_by, ADMIN_ID);

  check(
    'travel preparation now opens',
    (await repos.applications.advanceTravel(admin, target.id, 'start_preparation', ADMIN_ID)).ok,
    true,
  );
  check('and the case is in travel preparation', stageOf(target), 'travel_preparation');

  /* ======================================================================
     7. THE PROJECTION LEAKS NOTHING
     ====================================================================== */
  console.log('\nNo storage key reaches a client view model');

  const detail = await contracts.getForCase(admin, target.id);
  check('the contract projects for an admin', Boolean(detail), true);
  check(
    'and carries no storage path',
    Object.keys(detail ?? {}).some((k) => k.toLowerCase().includes('storage')),
    false,
  );
  check('the Agreement № is the case reference', detail?.reference, target.reference);
  check('the passport reaches an admin', typeof detail?.passportNumber, 'string');

  // A partner may see their own agency's case, but never the passport: it
  // lives on an admin-only table and the projection enforces that here too.
  const partnerCase = MOCK_APPLICATIONS.find((a) => {
    const student = MOCK_STUDENTS.find((s) => s.id === a.student_id);
    return student?.agency_id === partner.agencyId;
  })!;
  const partnerDetail = await contracts.getForCase(partner, partnerCase.id);
  check('a partner sees their own case', Boolean(partnerDetail), true);
  check('but never the passport number', partnerDetail?.passportNumber, null);

  const panel = readFileSync(
    'src/features/contracts/components/case-contract-panel.tsx',
    'utf8',
  ).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const field of ['contract_signed_storage_path', 'storage_path', 'passport_number']) {
    check(`the contract panel never reads ${field}`, panel.includes(field), false);
  }

  /* ======================================================================
     8. THE YCG SEAL IS GATED ON THE SIGNATURE
     ======================================================================

     A stamp on an unexecuted contract is a forgery of the company's own
     instrument, and a screenshot of one is indistinguishable from the real
     thing.

     THERE IS NOW EXACTLY ONE RENDER PATH. The transcribed template, the HTML
     preview and the .docx exporter are gone: none of them could carry the
     client's own design, and each was a second place the wording could drift
     from the file the business signs. The contract is the client's PDF with
     its blanks filled, so this section asserts one exporter and one route
     rather than three of each. The letter's suite asserts the same property
     about the letter.                                                      */
  console.log('\nThe YCG seal never appears on an unsigned contract');

  const stripComments = (source: string) =>
    source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  const pdf = stripComments(readFileSync('src/features/contracts/export/pdf.ts', 'utf8'));
  check(
    'the pdf reads the seal only when ycgSigned',
    pdf.includes('fields.ycgSigned ? await readSeal() : null'),
    true,
  );
  // Exactly one mention: the guard. A second is a render path the guard above
  // does not cover.
  check('and never calls readSeal unguarded', pdf.split('readSeal(').length - 1, 1);

  // The gate is answered from the RECORD, in the route, and handed to the
  // exporter as a boolean — a renderer that could decide this for itself is
  // one that will eventually stamp an unsigned document.
  check(
    'the pdf route resolves the gate from contract_ycg_signed_at',
    stripComments(
      readFileSync('src/app/api/applications/[id]/contract/pdf/route.ts', 'utf8'),
    ).includes('ycgSigned: Boolean(detail.ycgSignedAt)'),
    true,
  );

  /* ======================================================================
     9. THE CONTRACT IS THE CLIENT'S OWN DOCUMENT, NOT A REBUILD
     ======================================================================

     The exporter fills `public/media/contract your choice final (1).pdf` in
     place, so every logo, the BSMI emblem, the watermark and the typography
     are the client's. The field coordinates were measured against that file's
     geometry; a different page size or page count means they must be
     re-measured, so both are asserted here rather than discovered by an admin
     opening a contract with the student's name in the margin.               */
  console.log('\nThe contract is the client\'s own PDF');

  const source = await readFile(
    'public/media/contract your choice final (1).pdf',
  ).catch(() => null);
  check('the source document is in the repository', Boolean(source), true);

  if (source) {
    const built = await buildContractPdf({
      agreementNumber: 'YCG-2026-000910',
      day: '14',
      month: 'August',
      fullName: 'Fatou Camara',
      nationality: 'Senegal',
      passportNumber: 'A01234567',
      speciality: 'General Medicine',
      phone: '+221000000',
      email: 'w11@example.test',
      ycgSigned: false,
    });
    const loaded = await PDFDocument.load(built);
    check('the generated contract has the source page count', loaded.getPageCount(), SOURCE_PAGE.pages);
    const first = loaded.getPage(0).getSize();
    check('and the source page width', Math.round(first.width), SOURCE_PAGE.width);
    check('and the source page height', Math.round(first.height), SOURCE_PAGE.height);

    // The seal adds an image (and its soft mask); an unsigned contract must
    // carry only the images the source itself contains.
    const signed = await buildContractPdf({
      agreementNumber: 'YCG-2026-000910',
      day: '14',
      month: 'August',
      fullName: 'Fatou Camara',
      nationality: 'Senegal',
      passportNumber: 'A01234567',
      speciality: 'General Medicine',
      phone: '+221000000',
      email: 'w11@example.test',
      ycgSigned: true,
    });
    check('signing the contract makes it larger', signed.length > built.length, true);
  }

  console.log(`\n  passed=${pass} failed=${fail}\n`);
  process.exit(fail === 0 ? 0 : 1);
}

void main();
