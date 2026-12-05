import { getTranslations } from 'next-intl/server';
import {
  CheckCircle2,
  Circle,
  FileCheck2,
  FileDown,
  FileText,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { CaseStage } from '@/features/cases/lifecycle';
import type { Locale } from '@/i18n/routing';
import { ContractWorkflowActions, type ContractStepName } from './contract-workflow-actions';

/**
 * THE ENROLMENT CONTRACT, ON THE CASE PAGE
 * ========================================
 *
 * The same five moves as the admission letter, on a different instrument:
 * generate, YCG signs, released to the student, the returned signed copy is
 * recorded, an admin confirms it. It sits between a confirmed admission and
 * any travel arrangement, and nothing is booked before it is confirmed.
 *
 * THE PANEL ANSWERS "WHAT NOW", IN A SENTENCE, AT EVERY STAGE.
 *
 * Six states, six sentences, one control. `contract.guidance.*` carries the
 * words; this decides which one applies from the case stage. An admin should
 * never have to infer the next move from which markers happen to be ticked.
 *
 * THE SEAL IS ON THE DOCUMENT, NOT ON THIS PANEL. Once YCG has signed, the
 * printed contract and both downloads carry the client's scanned stamp — the
 * same asset and the same gate the admission letter uses. This panel shows the
 * signature as a dated marker, because a stamp in a workflow checklist is
 * decoration; on the instrument it is the instrument.
 *
 * VIEW MODEL
 *
 * Everything arrives already projected. `contract_signed_storage_path` is not
 * in this type and never reaches the client; the returned document is
 * reachable only through a signed URL minted per request, which is null in
 * mock mode — and the panel says so rather than showing a dead link.
 *
 * RTL: logical utilities only (`ms-`, `me-`, `text-start`, `gap-x-`). No
 * `ml-`, `mr-`, `pl-`, `pr-`, `left-`, `right-`, `text-left` or `text-right`
 * appears in this file or in its actions component.
 */

export type CaseContractView = {
  applicationId: string | null;
  /** Agreement № on the printed contract. `applications.reference`. */
  reference: string | null;
  generatedAt: string | null;
  ycgSignedAt: string | null;
  sentToStudentAt: string | null;
  studentSignedAt: string | null;
  confirmedAt: string | null;
  /** Name of the returned signed document, if one was recorded. */
  signedFileName: string | null;
  /** Short-lived signed URL for that document. Null when storage is absent. */
  signedFileUrl: string | null;
};

/** The five milestones the contract passes through, in order. */
const CONTRACT_STEPS = [
  'generated',
  'ycgSigned',
  'sentToStudent',
  'studentSigned',
  'confirmed',
] as const;
type ContractStep = (typeof CONTRACT_STEPS)[number];

/**
 * The one move that is legal from each stage.
 *
 * Mirrors `CASE_TRANSITIONS`, which the repository re-checks against the stage
 * it derives from stored records — and `applications_contract_order_ck`, which
 * the database checks against the columns. This only decides what to OFFER;
 * neither of the other two asks it anything.
 */
const NEXT_STEP: Partial<Record<CaseStage, ContractStepName>> = {
  admission_confirmed: 'generate',
  contract_generated: 'sign_ycg',
  contract_ycg_signed: 'mark_sent',
  contract_sent_to_student: 'record_student_signature',
  contract_student_signed: 'confirm',
};

/**
 * The sentence that tells the admin where the case stands and what happens
 * next. One per stage the contract can be at, including the confirmed end
 * state, which has no control but still has something to say.
 */
const GUIDANCE: Partial<Record<CaseStage, string>> = {
  admission_confirmed: 'admissionConfirmed',
  contract_generated: 'generated',
  contract_ycg_signed: 'ycgSigned',
  contract_sent_to_student: 'sentToStudent',
  contract_student_signed: 'studentSigned',
  contract_confirmed: 'confirmed',
};

export async function CaseContractPanel({
  view,
  caseStage,
  locale,
}: {
  view: CaseContractView;
  caseStage: CaseStage;
  locale: Locale;
}) {
  const t = await getTranslations('crm');

  const completed: Record<ContractStep, string | null> = {
    generated: view.generatedAt,
    ycgSigned: view.ycgSignedAt,
    sentToStudent: view.sentToStudentAt,
    studentSigned: view.studentSignedAt,
    confirmed: view.confirmedAt,
  };

  const nextStep = NEXT_STEP[caseStage] ?? null;
  const guidance = GUIDANCE[caseStage] ?? null;
  const bothSigned = Boolean(view.ycgSignedAt && view.studentSignedAt);

  /* ---- before the admission is confirmed --------------------------------
     Nothing to do and nothing to show. The control is withheld rather than
     rendered and refused, exactly as the letter panel withholds "generate"
     before a case is admitted.                                             */
  if (!view.generatedAt && !nextStep) {
    return (
      <p className="max-w-prose text-xs leading-relaxed text-muted-foreground">
        {t('contract.notYet')}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* ---- identity of the document ----------------------------------- */}
      {view.generatedAt && view.reference && (
        <div className="flex min-w-0 items-center gap-2">
          <FileText aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <span className="truncate font-mono text-xs tabular-nums">
            {t('contract.agreementNumber', { reference: view.reference })}
          </span>
        </div>
      )}

      {/* ---- the five milestones ---------------------------------------- */}
      <ol className="flex flex-col gap-2.5">
        {CONTRACT_STEPS.map((step) => {
          const at = completed[step];
          const done = Boolean(at);
          return (
            <li key={step} className="flex items-start gap-2.5">
              {done ? (
                <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
              ) : (
                <Circle aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground/50" />
              )}
              <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
                {/* Status in words as well as in the icon — the panel has to
                    survive greyscale and colour-blindness. */}
                <span className={cn('text-sm', !done && 'text-muted-foreground')}>
                  {t(`contract.step.${step}`)}
                </span>
                <span className="text-2xs text-muted-foreground">
                  {at ? formatDate(at, locale) : t('contract.pending')}
                </span>
              </div>
            </li>
          );
        })}
      </ol>

      {/* ---- both signatures, stated plainly ---------------------------- */}
      {view.generatedAt && (
        <section
          aria-labelledby="case-contract-signatures-heading"
          className={cn(
            'rounded-xl border px-4 py-3',
            bothSigned ? 'border-success/35 bg-success/8' : 'border-border bg-secondary',
          )}
        >
          <h3
            id="case-contract-signatures-heading"
            className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground"
          >
            {t('contract.signatures')}
          </h3>

          <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
            <SignatureMark
              label={t('contract.ycg')}
              at={view.ycgSignedAt}
              signedLabel={t('contract.signed')}
              waitingLabel={t('contract.notSigned')}
              locale={locale}
            />
            <SignatureMark
              label={t('contract.student')}
              at={view.studentSignedAt}
              signedLabel={t('contract.signed')}
              waitingLabel={t('contract.notSigned')}
              locale={locale}
            />
          </div>

          {bothSigned && (
            <p className="mt-3 flex items-start gap-1.5 text-xs leading-relaxed">
              <FileCheck2 aria-hidden className="mt-0.5 size-3.5 shrink-0 text-success" />
              {t('contract.bothSigned')}
            </p>
          )}
        </section>
      )}

      {/* ---- the generated document ------------------------------------- */}
      {view.generatedAt && view.applicationId && (
        <div className="flex flex-col gap-1.5">
          <p className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            {t('contract.document')}
          </p>
          <div className="flex flex-wrap gap-2">
            {/*
              ONE DOCUMENT, ONE SOURCE. Both buttons hit the same route, which
              fills the client's own PDF — the design is theirs, byte for byte.
              `?download=1` only changes the Content-Disposition.
            */}
            <Button asChild size="sm" variant="outline">
              <a
                href={`/api/applications/${view.applicationId}/contract/pdf`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <FileText aria-hidden />
                {t('contract.openContract')}
              </a>
            </Button>
            <Button asChild size="sm" variant="ghost">
              <a href={`/api/applications/${view.applicationId}/contract/pdf?download=1`}>
                <FileDown aria-hidden />
                {t('contract.downloadPdf')}
              </a>
            </Button>
          </div>
        </div>
      )}

      {/* ---- the returned document -------------------------------------- */}
      {view.studentSignedAt && (
        <div className="flex flex-col gap-1.5">
          <p className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            {t('contract.returnedDocument')}
          </p>
          <p className="truncate text-sm">{view.signedFileName ?? '—'}</p>
          {view.signedFileUrl ? (
            <Button asChild size="sm" variant="outline" className="self-start">
              <a href={view.signedFileUrl} target="_blank" rel="noopener noreferrer">
                <FileText aria-hidden />
                {t('contract.openSigned')}
              </a>
            </Button>
          ) : (
            // Honest, and specific about why. The record exists; the object
            // behind it does not, because no bucket is connected.
            <p className="text-2xs leading-relaxed text-muted-foreground">
              {t('contract.signedUnavailable')}
            </p>
          )}
        </div>
      )}

      {/* ---- what happens next, in a sentence, and the one control ------- */}
      {guidance && (
        <div className="flex flex-col gap-3 border-t border-border pt-4">
          <p className="flex max-w-prose items-start gap-1.5 text-xs leading-relaxed">
            {caseStage === 'contract_confirmed' ? (
              <CheckCircle2 aria-hidden className="mt-0.5 size-3.5 shrink-0 text-success" />
            ) : (
              <FileText aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
            )}
            {t(`contract.guidance.${guidance}`)}
          </p>
          {nextStep && view.applicationId && (
            <ContractWorkflowActions applicationId={view.applicationId} step={nextStep} />
          )}
        </div>
      )}
    </div>
  );
}

function SignatureMark({
  label,
  at,
  signedLabel,
  waitingLabel,
  locale,
}: {
  label: string;
  at: string | null;
  signedLabel: string;
  waitingLabel: string;
  locale: Locale;
}) {
  const done = Boolean(at);
  return (
    <div className="flex items-start gap-2">
      {done ? (
        <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
      ) : (
        <Circle aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground/50" />
      )}
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        <p className={cn('text-2xs', done ? 'text-muted-foreground' : 'text-muted-foreground/80')}>
          {done ? `${signedLabel} · ${formatDate(at!, locale)}` : waitingLabel}
        </p>
      </div>
    </div>
  );
}
