import { getTranslations } from 'next-intl/server';
import Image from 'next/image';
import {
  CheckCircle2,
  Circle,
  FileCheck2,
  FileText,
  ShieldCheck,
  ShieldOff,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { letterTemplate } from '@/config/letter-template';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { CaseStage } from '@/features/cases/lifecycle';
import type { Locale } from '@/i18n/routing';
import type { LetterStatus } from '@/types';
import { LetterWorkflowActions } from './letter-workflow-actions';

/**
 * LETTER & SIGNATURES, ON THE CASE PAGE
 * =====================================
 *
 * The admission letter has four operational states and two signatures, and an
 * admin working a case needs to see all six at once: generated, stamped by
 * YCG, released to the student, returned signed. Sending them to the letters
 * screen to find out which one applies is exactly the navigation the case
 * workspace exists to remove.
 *
 * WHAT LIVES HERE AND WHAT LIVES ON THE LETTER PAGE
 *
 * Here: the workflow — the four state markers, the two signature markers, and
 * the control for whichever step is actually next.
 *
 * There: the document itself — the full preview, the verification reference,
 * print and export. Issuing or revoking from a summary card, without seeing
 * what the letter says, is how the wrong letter goes out, so those controls
 * stay beside the preview.
 *
 * THE SEAL
 *
 * `letterTemplate.assets.agencySeal` is the client's real scanned seal. It is
 * rendered ONLY when `ycgSignedAt` is set — the same gate `LetterPreview` uses.
 * A seal on an unsigned letter is a forgery of your own letterhead, and a
 * screenshot of one is indistinguishable from the real thing.
 *
 * IT IS NOT A CRYPTOGRAPHIC SIGNATURE, and the caption says so.
 *
 * VIEW MODEL
 *
 * Everything arrives already projected. `signed_storage_path` is not in this
 * type and never reaches the client; the returned document is reachable only
 * through a signed URL minted per request, which is null in mock mode.
 */

export type CaseLetterView = {
  applicationId: string | null;
  letterId: string | null;
  reference: string | null;
  status: LetterStatus | null;
  issuedAt: string | null;
  ycgSignedAt: string | null;
  sentToStudentAt: string | null;
  studentSignedAt: string | null;
  admissionConfirmedAt: string | null;
  /** Name of the returned signed document, if one was recorded. */
  signedFileName: string | null;
  /** Short-lived signed URL for that document. Null when storage is absent. */
  signedFileUrl: string | null;
  verifiable: boolean;
};

/**
 * The five milestones the letter passes through, in order.
 *
 * `admissionConfirmed` belongs here rather than in the travel section: it is
 * the last thing that happens TO the letter, and an admin reading this panel
 * needs to see at a glance whether the document has been accepted or is still
 * waiting on someone. Travel is what follows, not part of it.
 */
const LETTER_STEPS = [
  'generated',
  'ycgSigned',
  'sentToStudent',
  'studentSigned',
  'admissionConfirmed',
] as const;
type LetterStep = (typeof LETTER_STEPS)[number];

export async function CaseLetterPanel({
  view,
  caseStage,
  locale,
}: {
  view: CaseLetterView;
  caseStage: CaseStage;
  locale: Locale;
}) {
  const t = await getTranslations('crm');

  /* ---- no letter yet ---------------------------------------------------- */
  if (!view.letterId) {
    // `admitted` is the only stage a letter can be generated from — the same
    // rule the repository enforces. Before that the honest answer is "not
    // yet", and the control is withheld rather than shown and refused.
    const canGenerate = caseStage === 'admitted' && Boolean(view.applicationId);

    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm font-medium">{t('letterSection.noneTitle')}</p>
        <p className="max-w-prose text-xs leading-relaxed text-muted-foreground">
          {canGenerate ? t('letterWorkflow.readyToGenerate') : t('letterSection.noneNotYet')}
        </p>
        {canGenerate && view.applicationId && (
          <LetterWorkflowActions
            step="generate"
            applicationId={view.applicationId}
            letterId={null}
          />
        )}
      </div>
    );
  }

  const completed: Record<LetterStep, string | null> = {
    generated: view.issuedAt,
    ycgSigned: view.ycgSignedAt,
    sentToStudent: view.sentToStudentAt,
    studentSigned: view.studentSignedAt,
    admissionConfirmed: view.admissionConfirmedAt,
  };

  /**
   * The one control that is actually next.
   *
   * Deliberately singular. Rendering all four and disabling three would make
   * an admin read four labels to find the one that works; a workflow panel's
   * job is to answer "what now", not to display an inventory.
   */
  const nextStep =
    caseStage === 'letter_generated'
      ? 'signYcg'
      : caseStage === 'ycg_signed'
        ? 'markSent'
        : caseStage === 'waiting_student_signature'
          ? 'recordSignature'
          : caseStage === 'student_signed'
            ? 'confirm'
            : null;

  const bothSigned = Boolean(view.ycgSignedAt && view.studentSignedAt);

  return (
    <div className="flex flex-col gap-5">
      {/* ---- identity of the document ---------------------------------- */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-center gap-2">
          <FileText aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <span className="tabular truncate font-mono text-xs">{view.reference}</span>
        </div>
        <div className="flex items-center gap-2">
          {view.status && (
            <Badge
              variant={
                view.status === 'issued' ? 'success' : view.status === 'draft' ? 'neutral' : 'destructive'
              }
              size="sm"
            >
              {t(`letterStatus.${view.status}`)}
            </Badge>
          )}
          <Badge variant={view.verifiable ? 'outline' : 'neutral'} size="sm">
            {view.verifiable ? (
              <ShieldCheck aria-hidden />
            ) : (
              <ShieldOff aria-hidden />
            )}
            {view.verifiable
              ? t('letters.verificationActive')
              : t('letterWorkflow.notVerifiable')}
          </Badge>
        </div>
      </div>

      {/* ---- the four milestones --------------------------------------- */}
      <ol className="flex flex-col gap-2.5">
        {LETTER_STEPS.map((step) => {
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
                  {t(`letterWorkflow.step.${step}`)}
                </span>
                <span className="text-2xs text-muted-foreground">
                  {at ? formatDate(at, locale) : t('letterWorkflow.pending')}
                </span>
              </div>
            </li>
          );
        })}
      </ol>

      {/* ---- both signatures, stated plainly ---------------------------- */}
      <section
        aria-labelledby="case-signatures-heading"
        className={cn(
          'rounded-xl border px-4 py-3',
          bothSigned ? 'border-success/35 bg-success/8' : 'border-border bg-secondary',
        )}
      >
        <h3
          id="case-signatures-heading"
          className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground"
        >
          {t('letterWorkflow.signatures')}
        </h3>

        <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
          <SignatureMark
            label={t('letterWorkflow.ycg')}
            at={view.ycgSignedAt}
            signedLabel={t('letterWorkflow.signed')}
            waitingLabel={t('letterWorkflow.notSigned')}
            locale={locale}
          />
          <SignatureMark
            label={t('letterWorkflow.student')}
            at={view.studentSignedAt}
            signedLabel={t('letterWorkflow.signed')}
            waitingLabel={t('letterWorkflow.notSigned')}
            locale={locale}
          />
        </div>

        {bothSigned && (
          <p className="mt-3 flex items-start gap-1.5 text-xs leading-relaxed">
            <FileCheck2 aria-hidden className="mt-0.5 size-3.5 shrink-0 text-success" />
            {t('letterWorkflow.bothSigned')}
          </p>
        )}

        {/* The seal, only once YCG has actually signed. */}
        {view.ycgSignedAt && letterTemplate.assets.agencySeal && (
          <div className="mt-3 flex items-center gap-3 border-t border-border/60 pt-3">
            <Image
              src={letterTemplate.assets.agencySeal}
              alt=""
              aria-hidden
              width={48}
              height={48}
              className="size-12 shrink-0 object-contain"
            />
            <p className="text-2xs leading-relaxed text-muted-foreground">
              {t('letterWorkflow.sealCaption')}
            </p>
          </div>
        )}
      </section>

      {/* ---- the returned document -------------------------------------- */}
      {view.studentSignedAt && (
        <div className="flex flex-col gap-1.5">
          <p className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            {t('letterWorkflow.returnedDocument')}
          </p>
          <p className="truncate text-sm">{view.signedFileName ?? '—'}</p>
          {view.signedFileUrl ? (
            <Button asChild size="sm" variant="outline" className="self-start">
              <a href={view.signedFileUrl} target="_blank" rel="noopener noreferrer">
                <FileText aria-hidden />
                {t('letterWorkflow.openSigned')}
              </a>
            </Button>
          ) : (
            // Honest, and specific about why. The record exists; the object
            // behind it does not, because no bucket is connected.
            <p className="text-2xs leading-relaxed text-muted-foreground">
              {t('letterWorkflow.signedUnavailable')}
            </p>
          )}
        </div>
      )}

      {/* ---- the one control that is next ------------------------------- */}
      {nextStep && view.letterId && (
        <div className="border-t border-border pt-4">
          <LetterWorkflowActions
            step={nextStep}
            applicationId={view.applicationId}
            letterId={view.letterId}
          />
        </div>
      )}

      <Button asChild size="sm" variant="ghost" className="self-start">
        <Link href={`${routes.admin.letters}/${view.letterId}`}>
          <FileText aria-hidden />
          {t('letterWorkflow.openWorkspace')}
        </Link>
      </Button>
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
