import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import {
  ArrowLeft,
  Banknote,
  Building2,
  FileSignature,
  FileText,
  FolderOpen,
  GraduationCap,
  History,
  Plane,
  Stamp,
  User,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Breadcrumbs } from '@/components/dashboard/breadcrumbs';
import { CrmSection, CrmField } from '@/components/dashboard/crm-section';
import { MockDataNotice } from '@/components/dashboard/mock-data-notice';
import { StageBadge } from '@/components/dashboard/stage-badge';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { siteConfig } from '@/config/site';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import { formatDate, formatMoney } from '@/lib/format';
import { decodeReturnTo } from '@/features/students/return-to';
import { buildCaseTimeline } from '@/features/students/case-timeline';
import { CaseTimeline } from '@/features/students/components/case-timeline';
import {
  CaseLetterPanel,
  type CaseLetterView,
} from '@/features/letters/components/case-letter-panel';
import {
  CaseTravelPanel,
  type CaseTravelView,
} from '@/features/cases/components/case-travel-panel';
import {
  CaseContractPanel,
  type CaseContractView,
} from '@/features/contracts/components/case-contract-panel';
import {
  CasePaymentPanel,
  type CasePaymentView,
} from '@/features/payments/components/case-payment-panel';
import type { PaymentPrompt } from '@/features/cases/components/next-action-panel';
import {
  AgencyContext,
  toAgencyContextView,
} from '@/features/agencies/components/agency-context';
import { buildDossier, resolveEducationBackground } from '@/features/cases/requirements';
import {
  AdmissionDecisionPanel,
  type AdmissionPanelView,
} from '@/features/admissions/components/admission-decision-panel';
import {
  CASE_PATH,
  nextActionFor,
  resolveCaseStage,
  type CaseInputs,
} from '@/features/cases/lifecycle';
import { CaseProgress } from '@/features/cases/components/case-progress';
import { NextActionPanel } from '@/features/cases/components/next-action-panel';
import {
  CaseDocumentCenter,
  type CaseDocument,
} from '@/features/cases/components/case-document-center';
import { CaseActions } from '@/features/cases/components/case-actions';
import type { Locale } from '@/i18n/routing';

export const dynamic = 'force-dynamic';

/**
 * ADMIN — STUDENT CASE COMMAND CENTER
 * ===================================
 *
 * One student, one case, one workspace. An admin opens this page and can run
 * the whole admission from it: read the dossier, review every document, see
 * where the case stands and what to do next, without navigating away.
 *
 * THE PAGE ANSWERS FIVE QUESTIONS, IN ORDER
 *
 *   1. Who is this?              → case header
 *   2. Where in the process?     → lifecycle rail
 *   3. What should I do now?     → next-action panel
 *   4. What is in the dossier?   → document centre (in-page viewer)
 *   5. What happened so far?     → application, letter, timeline
 *
 * COMPOSITION, NOT A BUNDLED PROJECTION
 *
 * Five repository reads assembled here, plus two pure domain functions
 * (`buildDossier`, `resolveCaseStage`). There is deliberately no
 * `getStudentCase()` returning everything pre-joined: it would exist only for
 * this screen and would duplicate what the documents and letters repositories
 * already answer.
 *
 * The case stage is DERIVED from those records wherever possible — see
 * `features/cases/lifecycle.ts`. Only two states are persisted, because only
 * two cannot be deduced.
 *
 * PRIVACY
 *
 * `storage_path` is never rendered. `passport_number` IS shown — this page is
 * behind `requireRole('admin')` and the column is revoked from `authenticated`
 * in the database, so a partner cannot obtain it by any route. Documents reach the viewer through signed URLs minted server-side
 * per request; the client never receives a storage path.
 */
export default async function AdminStudentCasePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const user = await requireRole('admin');
  const ctx = repositoryContext(user);
  const repos = getRepositories();

  const detail = await repos.students.getById(ctx, id);
  if (!detail) notFound();

  const [applications, documents, letters] = await Promise.all([
    repos.applications.listByStudent(ctx, id),
    repos.documents.listByStudent(ctx, id),
    repos.letters.listByStudent(ctx, id),
  ]);

  const t = await getTranslations('crm');
  const tPrograms = await getTranslations('programs');
  const tLevels = await getTranslations('programs.levels');
  const { student, agency } = detail;
  const application = applications[0] ?? null;
  const letter = letters[0] ?? null;

  // ---- domain ------------------------------------------------------------
  // The academic situation is now a stated fact on the application, not a
  // guess reconstructed from uploads. The old inference survives only as a
  // fallback for rows recorded before the column existed — see
  // `resolveEducationBackground` for why reading it off an uploaded transcript
  // was circular, and how it let an incomplete transfer dossier pass as
  // complete.
  const background = resolveEducationBackground(
    application?.education_background ?? null,
    documents,
  );
  const dossier = buildDossier(documents, background);

  const caseInputs: CaseInputs = {
    applicationStage: application?.stage ?? null,
    applicationSubmittedAt: application?.submitted_at ?? null,
    documentStatuses: documents.map((d) => d.status),
    missingRequiredCount: dossier.missingRequired,
    letterStatus: letter?.status ?? null,
    // Real signature workflow state, from the columns the case-workflow
    // migration adds. Scanned/visual signatures — not cryptographic ones.
    ycgSignedAt: letter?.ycg_signed_at ?? null,
    sentToStudentAt: letter?.sent_to_student_at ?? null,
    studentSignedAt: letter?.student_signed_at ?? null,
    admissionConfirmedAt: letter?.admission_confirmed_at ?? null,
    /* ---- the contract ----------------------------------------------------
       On the application, not the letter: the contract is the enrolment
       agreement for this case, and a case can in principle be re-lettered
       without being re-contracted.

       PAYMENT USED TO BE HERE, as the gate between the confirmed admission and
       travel. It is out of the lifecycle entirely — the columns and every
       recorded payment are untouched, they simply no longer decide a stage. */
    contractGeneratedAt: application?.contract_generated_at ?? null,
    contractYcgSignedAt: application?.contract_ycg_signed_at ?? null,
    contractSentToStudentAt: application?.contract_sent_to_student_at ?? null,
    contractStudentSignedAt: application?.contract_student_signed_at ?? null,
    contractConfirmedAt: application?.contract_confirmed_at ?? null,
    travelStartedAt: application?.travel_started_at ?? null,
    departedAt: application?.departed_at ?? null,
  };

  // The override covers only the two states no record can imply; it is
  // discarded automatically once the records move past it.
  const caseStage = resolveCaseStage(
    caseInputs,
    application?.case_stage_override ?? null,
  );
  const action = nextActionFor(caseStage, caseInputs);

  // ---- documents for the in-page viewer ----------------------------------
  // Signed URLs are minted here, server-side, one per uploaded document, and
  // only after the repository confirmed the caller may read each row. In mock
  // mode they are all null and the viewer states that plainly.
  /**
   * METADATA ONLY.
   *
   * This used to mint a signed URL for every document here — one row read and
   * one storage signing call each, so twelve round trips on a six-document
   * dossier, for files the admin had not opened. The viewer requests the URL
   * for the document it is actually showing; see `getDocumentUrl`.
   */
  const uploaded = [...dossier.slots, ...dossier.extras];

  const caseDocuments: CaseDocument[] = uploaded.map((slot) => {
    const record = slot.documentId
      ? documents.find((d) => d.id === slot.documentId)
      : null;
    return {
      id: slot.documentId ?? '',
      kind: slot.kind,
      status: slot.status,
      fileName: slot.fileName,
      mimeType: record?.mime_type ?? null,
      uploadedAt: slot.uploadedAt,
      rejectionReason: slot.rejectionReason,
      mandatory: slot.mandatory,
    };
  });

  /**
   * SIX INDEPENDENT READS, IN PARALLEL.
   *
   * These were sequential `await`s — program, then the signed-letter URL, then
   * the timeline — so their latencies added up even though none depends on
   * another. On a remote database that is round-trip times stacked for no
   * reason. The signed-contract URL and the payment ledger joined the same
   * batch rather than adding two more trips after it.
   *
   * NOTE on the timeline: `applications.getById` re-reads the application,
   * its student and its agency in order to return `timeline`, all of which
   * this page already holds. It is now off the critical path, but the
   * duplicate read remains — a narrow `timelineFor(applicationId)` on the
   * repository would remove it.
   */
  const [
    program,
    signedLetterUrl,
    signedContractUrl,
    applicationDetail,
    passportNumber,
    paymentDetail,
  ] = await Promise.all([
    application?.program_id ? repos.programs.getById(ctx, application.program_id) : null,
    letter ? repos.letters.signedLetterUrl(ctx, letter.id) : null,
    // Parallel with the letter's, and null unless a signed contract was
    // actually recorded and a bucket is connected.
    application ? repos.contracts.signedContractUrl(ctx, application.id) : null,
    application ? repos.applications.getById(ctx, application.id) : null,
    // Its own read: the column is revoked, so it cannot ride along in the
    // student row. Parallel, so it costs no extra latency.
    repos.students.passportNumber(ctx, id),
    // The whole payment ledger for this case: account, history and derived
    // summary. Admin-only at the repository and at RLS.
    application ? repos.payments.forCase(ctx, application.id) : null,
  ]);

  /**
   * The selected program, through the repository rather than a join or a
   * constant.
   *
   * One read for one program — the case page shows a single application, so
   * there is no N+1 to avoid here. The batched `getManyByIds` exists for the
   * list screens, which render one program per row.
   */

  /**
   * The admission panel's view model.
   *
   * Assembled here, in the Server Component, from records that never travel
   * further. Nothing below carries `passport_number`, `date_of_birth` or
   * `storage_path`, so the panel — and the client component inside it — cannot
   * leak what it was never given.
   */
  const admissionView: AdmissionPanelView = {
    applicationId: application?.id ?? null,
    studentName: student.full_name,
    caseStage,
    decidedAt: application?.decided_at ?? null,
    informationRequest:
      application?.case_stage_override === 'additional_information_required' &&
      application.case_override_note
        ? { note: application.case_override_note, at: application.case_override_at }
        : null,
    background,
    program,
    dossier: {
      approved: dossier.approved,
      required: dossier.required,
      missingRequired: dossier.missingRequired,
      pending: dossier.pending,
      rejected: dossier.rejected,
      complete: dossier.complete,
      // Named rather than counted: "2 documents missing" sends an admin back
      // to the checklist; "Passport, Diploma" does not.
      outstanding: dossier.slots
        .filter((slot) => slot.mandatory && slot.status !== 'approved')
        .map((slot) => slot.kind),
    },
  };

  /**
   * The letter workflow view.
   *
   * The signed URL for the returned document is minted here, server-side, one
   * per request, and only after the repository confirmed the caller may see
   * the letter. `signed_storage_path` is not in `CaseLetterView` and never
   * crosses to the client. In mock mode the URL is null and the panel says why.
   */

  const letterView: CaseLetterView = {
    applicationId: application?.id ?? null,
    letterId: letter?.id ?? null,
    reference: letter?.reference ?? null,
    status: letter?.status ?? null,
    issuedAt: letter?.issued_at ?? null,
    ycgSignedAt: letter?.ycg_signed_at ?? null,
    sentToStudentAt: letter?.sent_to_student_at ?? null,
    studentSignedAt: letter?.student_signed_at ?? null,
    admissionConfirmedAt: letter?.admission_confirmed_at ?? null,
    signedFileName: letter?.signed_file_name ?? null,
    signedFileUrl: signedLetterUrl?.url ?? null,
    // Whether verification would resolve — never the reference itself, which
    // is shown only on the letter's own screen.
    verifiable: letter?.status === 'issued',
  };

  /**
   * The contract workflow view.
   *
   * Same rule as the letter's: the signed URL for the returned document is
   * minted here, server-side, one per request, and only after the repository
   * confirmed the caller may see the case. `contract_signed_storage_path` is
   * not in `CaseContractView` and never crosses to the client. In mock mode
   * the URL is null and the panel says why.
   */
  const contractView: CaseContractView = {
    applicationId: application?.id ?? null,
    reference: application?.reference ?? null,
    generatedAt: application?.contract_generated_at ?? null,
    ycgSignedAt: application?.contract_ycg_signed_at ?? null,
    sentToStudentAt: application?.contract_sent_to_student_at ?? null,
    studentSignedAt: application?.contract_student_signed_at ?? null,
    confirmedAt: application?.contract_confirmed_at ?? null,
    signedFileName: application?.contract_signed_file_name ?? null,
    signedFileUrl: signedContractUrl?.url ?? null,
  };

  /**
   * The payment ledger, read in one call.
   *
   * `paymentDetail` carries the account, the whole history and a summary
   * derived by summing it — nothing on `applications` is read for money any
   * more. The six `payment_*` columns still exist and were copied into the
   * ledger by `20262001000000_payment_ledger.sql`; they are no longer a source
   * of truth and this page no longer touches them.
   *
   * `today` is resolved HERE rather than in the dialog, because a client
   * component computing "today" uses the browser's clock and timezone, and a
   * payment dated a day early is a payment dated wrong on a receipt.
   */
  const paymentView: CasePaymentView = {
    applicationId: application?.id ?? null,
    detail: paymentDetail,
    today: new Date().toISOString().slice(0, 10),
  };

  /**
   * THE MONEY LINE IN THE PURPLE PANEL — computed here, from the ledger, and
   * NOT from `caseStage`.
   *
   * Payments are not a lifecycle stage; `nextActionFor` knows nothing about a
   * balance and must not. So this is a second, independent prompt that the
   * panel renders beneath the lifecycle one.
   *
   * It appears only once the admission is CONFIRMED — the point at which money
   * is genuinely owed under the business flow. Before that a case may still be
   * rejected, and asking an admin to agree a total for a student who may never
   * enrol is work that gets undone. After it, the prompt persists through the
   * contract and travel, because a student may still be paying while their
   * file moves — which is the whole reason payments left the lifecycle.
   */
  const paymentPrompt: PaymentPrompt | null = (() => {
    if (!paymentDetail) return null;
    if (CASE_PATH.indexOf(caseStage) < CASE_PATH.indexOf('admission_confirmed')) return null;

    const { summary } = paymentDetail;
    if (summary.status === 'notConfigured') return { kind: 'setUp' };
    if (summary.status === 'paid') return { kind: 'settled' };
    return {
      kind: 'record',
      amount: formatMoney(summary.remaining ?? 0, summary.currency, locale),
    };
  })();

  const travelView: CaseTravelView = {
    applicationId: application?.id ?? null,
    travelStartedAt: application?.travel_started_at ?? null,
    departedAt: application?.departed_at ?? null,
    // Arrival is the academic stage, not a fourth timestamp.
    arrivedAt: application?.stage === 'arrived' ? application.updated_at : null,
  };

  const timeline = buildCaseTimeline({
    events: applicationDetail?.timeline ?? [],
    documents,
    letters,
  });

  const backHref = decodeReturnTo(routes.admin.students, (await searchParams).back);
  const applicationHref = application
    ? `${routes.admin.applications}/${application.id}`
    : null;
  const letterHref = letter
    ? `${routes.admin.letters}/${letter.id}`
    : routes.admin.letters;

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <Breadcrumbs
          items={[
            { label: t('students.title'), href: backHref },
            { label: student.full_name },
          ]}
        />
        <Button asChild variant="ghost" size="sm" className="-me-2">
          <Link href={backHref}>
            <ArrowLeft aria-hidden className="rtl:rotate-180" />
            {t('students.backToList')}
          </Link>
        </Button>
      </div>

      <MockDataNotice />

      {/* ---- case header: compact, operational, not a hero -------------- */}
      <Card variant="surface" padding="md" className="mb-3">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
              <h1 className="truncate text-xl font-medium tracking-[-0.02em] md:text-2xl">
                {student.full_name}
              </h1>
              {application && (
                <span className="tabular text-muted-foreground font-mono text-xs">
                  {application.reference}
                </span>
              )}
            </div>

            {/* Origin · programme · destination, the one-line case identity. */}
            <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              <span>{agency ? agency.name : t('source.direct')}</span>
              <span aria-hidden>·</span>
              <span>{siteConfig.university.city}</span>
              <span aria-hidden>·</span>
              <span>{siteConfig.university.name}</span>
            </p>

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <Badge variant="accent" size="sm">
                {t(`caseStage.${caseStage}`)}
              </Badge>
              {application && <StageBadge stage={application.stage} size="sm" />}
              <Badge
                variant={student.source === 'direct' ? 'accent' : 'neutral'}
                size="sm"
              >
                {t(`source.${student.source}`)}
              </Badge>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {applicationHref && (
              <Button asChild size="sm" variant="outline">
                <Link href={applicationHref}>
                  <FileText />
                  {t('actions.openApplication')}
                </Link>
              </Button>
            )}
            <CaseActions
              studentId={student.id}
              studentEmail={student.email}
              letterHref={letterHref}
              hasLetter={Boolean(letter)}
            />
          </div>
        </div>

        <div className="border-border mt-4 border-t pt-4">
          <CaseProgress stage={caseStage} />
        </div>
      </Card>

      <NextActionPanel action={action} payment={paymentPrompt} className="mb-4" />

      {/* ---- the dossier: every document, one viewer, no navigation ----- */}
      <CrmSection
        id="documents"
        title={t('dossier.title')}
        icon={FolderOpen}
        className="mb-4"
        action={
          <span className="text-muted-foreground text-xs">
            {t('dossier.summary', {
              uploaded: dossier.uploaded,
              required: dossier.required,
              approved: dossier.approved,
              pending: dossier.pending,
            })}
          </span>
        }
      >
        <CaseDocumentCenter documents={caseDocuments} />
      </CrmSection>

      <div className="grid gap-4 xl:grid-cols-12">
        <div className="flex flex-col gap-4 xl:col-span-7">
          <CrmSection
            id="application"
            title={t('detail.application')}
            icon={GraduationCap}
          >
            {application ? (
              <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
                <CrmField
                  label={t('columns.reference')}
                  value={application.reference}
                  mono
                />
                <CrmField
                  label={t('columns.stage')}
                  value={t(`stage.${application.stage}`)}
                />
                {/* Through the repository, not a constant. The page shows
                    what the application is actually attached to — including a
                    program that has since been withdrawn from the catalogue,
                    which is why `getById` and not `list`. */}
                <CrmField label={t('caseHeader.program')} value={program?.name ?? null} />
                {program?.level && (
                  <CrmField label={tPrograms('levelLabel')} value={tLevels(program.level)} />
                )}
                {program?.speciality && (
                  <CrmField label={tPrograms('specialityLabel')} value={program.speciality} />
                )}
                <CrmField
                  label={t('admission.education')}
                  value={t(`educationBackground.${background}`)}
                />
                <CrmField
                  label={t('caseHeader.destination')}
                  value={
                    program
                      ? `${program.city}, ${program.country}`
                      : siteConfig.university.city
                  }
                />
                <CrmField
                  label={t('detail.submitted')}
                  value={
                    application.submitted_at
                      ? formatDate(application.submitted_at, locale)
                      : null
                  }
                />
                <CrmField
                  label={t('detail.decided')}
                  value={
                    application.decided_at
                      ? formatDate(application.decided_at, locale)
                      : null
                  }
                />
              </dl>
            ) : (
              <p className="text-muted-foreground text-sm">
                {t('empty.applicationsStudentBody')}
              </p>
            )}
          </CrmSection>

          <CrmSection title={t('detail.personal')} icon={User}>
            <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
              <CrmField label={t('columns.student')} value={student.full_name} />
              <CrmField label={t('columns.email')} value={student.email} />
              <CrmField label={t('detail.phone')} value={student.phone} />
              <CrmField label={t('detail.nationality')} value={student.nationality} />
              {/* Where they live, which routes the visa and travel steps —
                  routinely different from the passport they hold. */}
              <CrmField label={t('detail.city')} value={student.city} />
              <CrmField
                label={t('detail.dateOfBirth')}
                value={
                  student.date_of_birth ? formatDate(student.date_of_birth, locale) : null
                }
              />
              {/*
                Rendered on this page only, which is behind requireRole('admin').
                The column is revoked from `authenticated` at database level, so
                a partner cannot read it even by calling PostgREST directly.
              */}
              <CrmField label={t('detail.passportNumber')} value={passportNumber} mono />
              <CrmField
                label={t('columns.created')}
                value={formatDate(student.created_at, locale)}
              />
              <CrmField
                label={t('columns.updated')}
                value={formatDate(student.updated_at, locale)}
              />
            </dl>
          </CrmSection>

          <CrmSection title={t('detail.timeline')} icon={History}>
            <CaseTimeline
              items={timeline}
              locale={locale}
              emptyBody={t('empty.timelineBody')}
            />
          </CrmSection>
        </div>

        <div className="flex flex-col gap-4 xl:col-span-5">
          {/* The operational centre of the case: everything the admission
              decision depends on, then the decision itself. */}
          <CrmSection
            id="admission"
            title={t('caseSection.admission')}
            icon={GraduationCap}
          >
            <AdmissionDecisionPanel view={admissionView} locale={locale} />
          </CrmSection>

          {/* Letter, both signatures and the seal — the whole F6/F7 spine,
              without leaving the case. */}
          <CrmSection
            id="letter"
            title={t('caseSection.letterAndSignatures')}
            icon={Stamp}
          >
            <CaseLetterPanel view={letterView} caseStage={caseStage} locale={locale} />
          </CrmSection>

          {/* Between the signed letter and the first travel arrangement: the
              enrolment contract. Travel does not open until it is confirmed. */}
          <CrmSection
            id="contract"
            title={t('caseSection.contract')}
            icon={FileSignature}
          >
            <CaseContractPanel
              view={contractView}
              caseStage={caseStage}
              locale={locale}
            />
          </CrmSection>

          {/*
            PAYMENTS ARE NOT PART OF THE LIFECYCLE, and this section is the
            proof rather than the exception: it takes no `caseStage`, it gates
            nothing, and it is not a dot on the rail. It is a ledger that
            happens to be rendered beside a workflow.
          */}
          <CrmSection
            id="payment"
            title={t('caseSection.payment')}
            icon={Banknote}
            action={
              application ? (
                <Link
                  href={`${routes.admin.payments}?q=${encodeURIComponent(application.reference)}`}
                  className="text-2xs text-muted-foreground font-medium underline-offset-4 hover:underline"
                >
                  {t('payment.openLedger')}
                </Link>
              ) : undefined
            }
          >
            <CasePaymentPanel view={paymentView} locale={locale} />
          </CrmSection>

          <CrmSection id="travel" title={t('caseSection.travel')} icon={Plane}>
            <CaseTravelPanel view={travelView} caseStage={caseStage} locale={locale} />
          </CrmSection>

          <CrmSection title={t('columns.agency')} icon={Building2}>
            <AgencyContext
              agency={agency ? toAgencyContextView(agency) : null}
              source={student.source}
            />
          </CrmSection>
        </div>
      </div>
    </>
  );
}
