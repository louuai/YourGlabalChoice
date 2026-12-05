'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, CircleAlert, CircleDot, Paperclip, X } from 'lucide-react';
import { useWorkflowAction } from '@/lib/hooks/use-workflow-action';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { INTAKE_MAX_BYTES, INTAKE_MIME_TYPES } from '@/features/applications/intake';
import { uploadStudentDocument } from '../server/actions';
import type { RequirementSlot, RequirementStatus } from '@/features/cases/requirements';
import type { DocumentKind } from '@/types';

/**
 * THE AGENCY'S DOSSIER CHECKLIST
 * ==============================
 *
 * What is still owed on one student, and the one place a partner can do
 * something about it.
 *
 * THE LIST IS NOT WRITTEN HERE. The slots arrive already built by
 * `buildDossier()` on the server — the same function the admin checklist, the
 * completeness count and the admission gate read. A second list in this file
 * would drift the first time YCG changes what it asks for, and the failure
 * mode is an agency that uploaded everything it was shown facing an admin
 * whose dossier still says incomplete.
 *
 * WHAT A PARTNER CAN DO HERE: add a file to a slot, or replace one that was
 * rejected. That is all. There is no approve, no reject, and no delete —
 * neither in this component nor in the repository nor in the database, which
 * gives a partner no UPDATE and no DELETE on `documents` at all.
 *
 * REPLACING IS AN INSERT, NOT AN EDIT. The new file supersedes the old one
 * because `buildDossier` reads the NEWEST of each kind; the rejected row and
 * the reason it was rejected survive. An agency cannot make a refusal
 * disappear by uploading over it, and that is deliberate.
 *
 * THE REJECTION REASON IS SHOWN. An agency told only "rejected" uploads the
 * same scan again.
 *
 * RTL: logical utilities only — `gap-`, `ms-`, `text-start`.
 */

const MAX_MB = Math.round(INTAKE_MAX_BYTES / (1024 * 1024));

const GLYPH: Record<RequirementStatus, typeof Check> = {
  approved: Check,
  rejected: X,
  pending: CircleDot,
  missing: CircleAlert,
};

const TONE: Record<RequirementStatus, string> = {
  approved: 'text-success',
  rejected: 'text-destructive',
  pending: 'text-gold-deep',
  missing: 'text-muted-foreground/60',
};

const BADGE: Record<RequirementStatus, 'success' | 'destructive' | 'warning' | 'neutral'> = {
  approved: 'success',
  rejected: 'destructive',
  pending: 'warning',
  missing: 'neutral',
};

export function PartnerDossier({
  studentId,
  slots,
}: {
  studentId: string;
  slots: readonly RequirementSlot[];
}) {
  const t = useTranslations('crm');
  const tp = useTranslations('partner');
  const { pending, error, setError, run } = useWorkflowAction({
    // This component renders `error` directly, so its fallback is a SENTENCE
    // rather than the key the CRM components translate themselves.
    fallbackError: tp('intake.errors.unknown'),
  });
  /** Which slot is mid-upload — so one file does not spin every button. */
  const [busyKind, setBusyKind] = useState<DocumentKind | null>(null);

  function upload(kind: DocumentKind, file: File | null) {
    setError(null);
    if (!file) return;

    // Refused here as well as on the server, so the agency is told before it
    // waits for an upload that was never going to be accepted.
    if (file.size === 0) return setError(tp('intake.errors.emptyFile'));
    if (file.size > INTAKE_MAX_BYTES) {
      return setError(tp('intake.errors.tooLarge', { max: MAX_MB }));
    }
    if (!(INTAKE_MIME_TYPES as readonly string[]).includes(file.type)) {
      return setError(tp('intake.errors.unsupportedFile'));
    }

    const formData = new FormData();
    formData.set('studentId', studentId);
    formData.set('kind', kind);
    formData.set('file', file);

    setBusyKind(kind);
    // See `useWorkflowAction`: the spinner belongs to the upload, not to the
    // page repaint that follows it. The repaint is what re-reads the dossier
    // from the repository — the page is `force-dynamic` — but the slot stops
    // spinning the moment the file has actually landed.
    void run(async () => {
      const result = await uploadStudentDocument(formData);
      // The server answers with a key; this panel shows sentences.
      return result.ok
        ? result
        : {
            ok: false as const,
            error: tp(`intake.errors.${result.error.split('.').pop() ?? 'unknown'}`),
          };
    }).finally(() => setBusyKind(null));
  }

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </p>
      )}

      <ul className="flex flex-col gap-2">
        {slots.map((slot) => (
          <DossierSlot
            key={slot.kind}
            slot={slot}
            label={t(`documentKind.${slot.kind}`)}
            statusLabel={
              slot.status === 'missing'
                ? tp('dossier.missing')
                : t(`documentStatus.${slot.status}`)
            }
            requiredLabel={tp('dossier.required')}
            optionalLabel={tp('dossier.optional')}
            uploadLabel={tp('dossier.upload')}
            replaceLabel={tp('dossier.replace')}
            reasonLabel={t('documents.rejectReasonLabel')}
            busy={pending && busyKind === slot.kind}
            disabled={pending}
            onSelect={(file) => upload(slot.kind, file)}
          />
        ))}
      </ul>

      <p className="text-2xs text-muted-foreground">{tp('dossier.hint', { max: MAX_MB })}</p>
    </div>
  );
}

function DossierSlot({
  slot,
  label,
  statusLabel,
  requiredLabel,
  optionalLabel,
  uploadLabel,
  replaceLabel,
  reasonLabel,
  busy,
  disabled,
  onSelect,
}: {
  slot: RequirementSlot;
  label: string;
  statusLabel: string;
  requiredLabel: string;
  optionalLabel: string;
  uploadLabel: string;
  replaceLabel: string;
  reasonLabel: string;
  busy: boolean;
  disabled: boolean;
  onSelect: (file: File | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const Icon = GLYPH[slot.status];

  /**
   * An APPROVED document offers no replace button.
   *
   * The upload would be accepted — the database has no rule against it — but
   * superseding an approved document silently resets that slot to `pending`
   * and the admin re-reviews work they had already finished. Nothing is lost:
   * an agency that genuinely needs to change an approved document asks the
   * admissions team, which is the conversation that should happen anyway.
   */
  const replaceable = slot.status !== 'approved';

  return (
    <li className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          <Icon aria-hidden className={cn('size-4 shrink-0', TONE[slot.status])} />
          <span className="truncate text-sm font-medium">{label}</span>
          <Badge variant={slot.mandatory ? 'outline' : 'neutral'} size="sm">
            {slot.mandatory ? requiredLabel : optionalLabel}
          </Badge>
        </span>

        <span className="flex items-center gap-2">
          {/* Status in words, never colour or glyph alone. */}
          <Badge variant={BADGE[slot.status]} size="sm">
            {statusLabel}
          </Badge>
          {replaceable && (
            <Button
              variant="outline"
              size="sm"
              loading={busy}
              disabled={disabled}
              onClick={() => input.current?.click()}
            >
              <Paperclip aria-hidden />
              {slot.documentId ? replaceLabel : uploadLabel}
            </Button>
          )}
        </span>
      </div>

      {slot.fileName && (
        <p className="truncate text-2xs text-muted-foreground">{slot.fileName}</p>
      )}

      {slot.status === 'rejected' && slot.rejectionReason && (
        <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
          <span className="font-medium">{reasonLabel}: </span>
          {slot.rejectionReason}
        </p>
      )}

      <input
        ref={input}
        type="file"
        className="sr-only"
        accept={INTAKE_MIME_TYPES.join(',')}
        onChange={(event) => {
          const file = event.target.files?.[0] ?? null;
          // Cleared so choosing the SAME file again still fires `change`.
          event.target.value = '';
          onSelect(file);
        }}
      />
    </li>
  );
}
