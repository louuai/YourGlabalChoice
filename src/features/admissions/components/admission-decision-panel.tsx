import { getTranslations } from 'next-intl/server';
import { AlertTriangle, Ban, CheckCircle2, Clock, GraduationCap, MapPin } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { formatDate } from '@/lib/format';
import type { CaseStage } from '@/features/cases/lifecycle';
import type { ProgramSummary } from '@/lib/data/types';
import type { DocumentKind, EducationBackground } from '@/types';
import type { Locale } from '@/i18n/routing';
import { AdmissionDecisionActions, StartAdmissionReview } from './admission-decision-actions';

/**
 * ADMISSION DECISION — THE CONTROL PANEL
 * ======================================
 *
 * The one place an admin decides whether a student is admitted, and everything
 * that decision depends on, in the order the decision is actually made:
 *
 *   where the case stands  →  is the dossier complete  →  what was applied for
 *   →  the three outcomes
 *
 * WHY THE FACTS COME FIRST AND THE BUTTONS LAST
 *
 * Putting the controls at the top would let an admin decide before reading,
 * which is precisely the failure this panel exists to prevent — the dossier
 * summary is not decoration, it is the precondition. Reading top to bottom is
 * the review.
 *
 * WHAT IS A VIEW MODEL AND WHY
 *
 * Everything below arrives as plain, already-projected values. No `Student`,
 * no `Application`, no `StoredDocument` crosses into this component, so
 * `passport_number`, `date_of_birth` and `storage_path` cannot reach the
 * client bundle even by accident — there is no object here that carries them.
 * The only client component in the subtree receives three primitives.
 *
 * RESTRAINT
 *
 * No gradients, no animation, no oversized cards. The visual weight is spent
 * on exactly two things: whether the dossier blocks the decision, and which
 * outcome each control produces. Everything else is a labelled row.
 */

export type AdmissionDossierView = {
  approved: number;
  required: number;
  missingRequired: number;
  pending: number;
  rejected: number;
  complete: boolean;
  /** Mandatory kinds with nothing approved in them yet. Named, not counted. */
  outstanding: readonly DocumentKind[];
};

export type AdmissionPanelView = {
  applicationId: string | null;
  studentName: string;
  caseStage: CaseStage;
  /** When the admission decision was recorded, if it has been. */
  decidedAt: string | null;
  /** The note left with the last request for more information, if any. */
  informationRequest: { note: string; at: string | null } | null;
  background: EducationBackground;
  program: ProgramSummary | null;
  dossier: AdmissionDossierView;
};

/**
 * How the current stage relates to the decision.
 *
 * `open` is the only one that renders controls; every other stage explains
 * itself instead, because an operator who cannot act needs to know why far
 * more than they need a greyed-out button.
 */
type DecisionPosture = 'open' | 'tooEarly' | 'admitted' | 'rejected' | 'waiting' | 'closed';

function postureFor(stage: CaseStage): DecisionPosture {
  switch (stage) {
    case 'admission_review':
      return 'open';
    case 'new_lead':
    case 'application_submitted':
    case 'document_review':
    case 'documents_validated':
      return 'tooEarly';
    case 'additional_information_required':
      return 'waiting';
    case 'rejected':
      return 'rejected';
    case 'withdrawn':
      return 'closed';
    default:
      // Everything from `admitted` onward: the decision was made and the case
      // has moved into the letter, signature or travel phase.
      return 'admitted';
  }
}

const POSTURE_ICON = {
  open: Clock,
  tooEarly: Clock,
  admitted: CheckCircle2,
  rejected: Ban,
  waiting: AlertTriangle,
  closed: Ban,
} as const;

export async function AdmissionDecisionPanel({
  view,
  locale,
}: {
  view: AdmissionPanelView;
  locale: Locale;
}) {
  const t = await getTranslations('crm');
  const posture = postureFor(view.caseStage);
  const StatusIcon = POSTURE_ICON[posture];

  const { dossier } = view;
  // Guarded so a case with no mandatory documents at all cannot divide by zero
  // and render a NaN-width bar.
  const progress =
    dossier.required === 0
      ? 100
      : Math.round((Math.max(0, dossier.required - dossier.missingRequired) / dossier.required) * 100);

  return (
    <div className="flex flex-col gap-5">
      {/* ---- 1. where the decision stands ------------------------------- */}
      <div className="flex items-start gap-3">
        <StatusIcon
          aria-hidden
          className={cn(
            'mt-0.5 size-4 shrink-0',
            posture === 'admitted' && 'text-success',
            posture === 'rejected' && 'text-destructive',
            posture === 'waiting' && 'text-gold-deep',
            (posture === 'open' || posture === 'tooEarly' || posture === 'closed') &&
              'text-muted-foreground',
          )}
        />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={
                posture === 'admitted'
                  ? 'success'
                  : posture === 'rejected' || posture === 'closed'
                    ? 'destructive'
                    : posture === 'waiting'
                      ? 'warning'
                      : 'accent'
              }
              size="sm"
            >
              {t(`caseStage.${view.caseStage}`)}
            </Badge>
            {view.decidedAt && (
              <span className="text-2xs text-muted-foreground">
                {t('admission.decidedOn', { date: formatDate(view.decidedAt, locale) })}
              </span>
            )}
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
            {t(`admission.posture.${posture}`)}
          </p>
        </div>
      </div>

      {/* ---- 2. the dossier: the precondition, stated as a fact --------- */}
      <section aria-labelledby="admission-dossier-heading" className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <h3
            id="admission-dossier-heading"
            className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground"
          >
            {t('dossier.title')}
          </h3>
          <span className="text-xs font-medium">
            {t('dossier.approvedOf', {
              approved: dossier.approved,
              required: dossier.required,
            })}
          </span>
        </div>

        {/*
          A meter, not a decorative bar: it carries the same number the text
          beside it does, so the visual is redundant rather than load-bearing.
          `dir`-agnostic because the flex row reverses with the document.
        */}
        <div
          role="meter"
          aria-valuemin={0}
          aria-valuemax={dossier.required}
          aria-valuenow={Math.max(0, dossier.required - dossier.missingRequired)}
          aria-label={t('dossier.title')}
          className="h-1.5 w-full overflow-hidden rounded-full bg-secondary"
        >
          <div
            className={cn(
              'h-full rounded-full transition-[width] duration-500',
              dossier.complete ? 'bg-success' : 'bg-gold',
            )}
            style={{ width: `${progress}%` }}
          />
        </div>

        {dossier.complete ? (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <CheckCircle2 aria-hidden className="size-3.5 text-success" />
            {t('admission.dossierComplete')}
          </p>
        ) : (
          <div className="flex flex-col gap-1.5">
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <AlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0 text-gold-deep" />
              {t('admission.dossierIncomplete', { count: dossier.missingRequired })}
            </p>
            {dossier.outstanding.length > 0 && (
              <ul className="flex flex-wrap gap-1.5">
                {dossier.outstanding.map((kind) => (
                  <li key={kind}>
                    <Badge variant="outline" size="sm">
                      {t(`documentKind.${kind}`)}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {(dossier.pending > 0 || dossier.rejected > 0) && (
          <p className="text-2xs text-muted-foreground">
            {dossier.pending > 0 && t('documents.countPending', { count: dossier.pending })}
            {dossier.pending > 0 && dossier.rejected > 0 && ' · '}
            {dossier.rejected > 0 && t('documents.countRejected', { count: dossier.rejected })}
          </p>
        )}
      </section>

      {/* ---- 3. what was applied for ------------------------------------ */}
      <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
        <section aria-labelledby="admission-education-heading" className="flex flex-col gap-1.5">
          <h3
            id="admission-education-heading"
            className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground"
          >
            {t('admission.education')}
          </h3>
          <div className="flex items-center gap-2">
            <GraduationCap aria-hidden className="size-4 text-muted-foreground" />
            <span className="text-sm">{t(`educationBackground.${view.background}`)}</span>
          </div>
          <p className="text-2xs leading-relaxed text-muted-foreground">
            {t(`educationBackground.${view.background}Help`)}
          </p>
        </section>

        <section aria-labelledby="admission-program-heading" className="flex flex-col gap-1.5">
          <h3
            id="admission-program-heading"
            className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground"
          >
            {t('admission.program')}
          </h3>
          {view.program ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm">{view.program.name}</span>
                <Badge variant={view.program.isActive ? 'success' : 'outline'} size="sm">
                  {view.program.isActive
                    ? t('admission.programActive')
                    : t('admission.programInactive')}
                </Badge>
              </div>
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <MapPin aria-hidden className="size-3.5 shrink-0" />
                <span>
                  {view.program.university} · {view.program.city}, {view.program.country}
                </span>
              </p>
              {(view.program.degree || view.program.durationYears || view.program.language) && (
                <p className="text-2xs text-muted-foreground">
                  {[
                    view.program.degree,
                    view.program.durationYears
                      ? t('admission.programYears', { years: view.program.durationYears })
                      : null,
                    view.program.language,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
            </>
          ) : (
            <p className="text-xs text-muted-foreground">{t('admission.programUnknown')}</p>
          )}
        </section>
      </div>

      {/* The note left with the last information request. Shown wherever it is
          still the reason the case is not moving — an unexplained wait is the
          most common support question this product generates. */}
      {view.informationRequest && posture === 'waiting' && (
        <div className="rounded-xl border border-gold/35 bg-gold-soft/40 px-4 py-3">
          <p className="text-2xs font-semibold uppercase tracking-[0.08em] text-gold-deep">
            {t('admission.informationRequested')}
            {view.informationRequest.at
              ? ` · ${formatDate(view.informationRequest.at, locale)}`
              : ''}
          </p>
          <p className="mt-1 text-xs leading-relaxed">{view.informationRequest.note}</p>
        </div>
      )}

      {/* ---- 4. the three outcomes -------------------------------------- */}
      <div className="border-t border-border pt-4">
        <h3 className="mb-3 text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
          {t('admission.decision')}
        </h3>

        {posture === 'open' && view.applicationId ? (
          <AdmissionDecisionActions
            applicationId={view.applicationId}
            canAdmit={view.dossier.complete}
            studentName={view.studentName}
          />
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-xs leading-relaxed text-muted-foreground">
              {t(`admission.unavailable.${posture}`)}
            </p>
            {/* The dossier is validated and nobody has picked the case up.
                This is the step that opens the decision. */}
            {view.caseStage === 'documents_validated' && view.applicationId && (
              <StartAdmissionReview applicationId={view.applicationId} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
