'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import {
  Download,
  FileDown,
  FileSignature,
  Mail,
  Printer,
  Info,
  CheckCircle2,
  Stamp,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { sendAdmissionLetter } from '../server/send-actions';
import type { LetterStatus } from '@/types';

/**
 * DELIVERY — EMAIL, PDF, DOCX
 *
 * Three ways the letter leaves the system, with one rule between them: none of
 * it is available for a DRAFT. A draft has not been released, so exporting or
 * emailing one would put an unfinished document into circulation looking
 * final. The panel says that rather than hiding the buttons, so the operator
 * knows the next step is to issue.
 *
 * WHY THE RECIPIENT IS DISPLAYED BUT NOT EDITABLE
 *
 * The address shown here is the student's, read from their record. The Server
 * Action reads it again server-side and ignores anything the form sends — an
 * editable recipient would let a crafted request redirect a letter carrying a
 * passport number to any address. Showing it lets the operator confirm the
 * destination; not submitting it means the destination cannot be tampered
 * with.
 *
 * PDF goes through the browser's print dialog — see the print route for why
 * that beats a second rendering engine.
 */
export function LetterDelivery({
  letterId,
  status,
  recipientEmail,
  printHref,
  docxHref,
  signedUrl,
  signedFileName,
  emailConfigured,
}: {
  letterId: string;
  status: LetterStatus;
  recipientEmail: string | null;
  printHref: string;
  docxHref: string;
  /**
   * Short-lived signed URL for the document the student returned, carrying
   * BOTH signatures. Null until the admin has recorded one — and null in mock
   * mode, where no object exists behind the record.
   */
  signedUrl: string | null;
  signedFileName: string | null;
  /** False until a transactional provider is configured server-side. */
  emailConfigured: boolean;
}) {
  const t = useTranslations('crm');
  const [pickerOpen, setPickerOpen] = useState(false);
  /** Both signatures are on file, so there are two distinct documents. */
  const hasSigned = Boolean(signedFileName);
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const released = status === 'issued';

  function send() {
    setError(null);
    const formData = new FormData();
    formData.set('letterId', letterId);
    startTransition(async () => {
      const result = await sendAdmissionLetter(formData);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setConfirming(false);
      setSent(true);
    });
  }

  if (!released) {
    return (
      <p className="text-sm text-muted-foreground">
        {status === 'draft' ? t('delivery.draftBlocked') : t('delivery.revokedBlocked')}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* ---- exports ----------------------------------------------------
          TWO DOCUMENTS CAN EXIST, AND THEY ARE NOT INTERCHANGEABLE.

          · The GENERATED letter — built from the client's template plus this
            student's record. It carries the YCG seal once YCG has signed, and
            nothing else. This is what goes to the student.
          · The RETURNED letter — the file the student sent back, carrying both
            signatures. This is the one a consulate or the institute asks for.

          Before the student returns anything there is only the first, so the
          buttons act directly. Once the second exists, downloading without
          saying which one you mean is how the wrong document gets emailed to
          an embassy — so the choice becomes explicit.
      */}
      {hasSigned ? (
        <>
          <Button size="sm" variant="outline" className="self-start" onClick={() => setPickerOpen(true)}>
            <FileDown />
            {t('delivery.download')}
          </Button>
          <p className="text-2xs leading-relaxed text-muted-foreground">
            {t('delivery.bothAvailable')}
          </p>
        </>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="outline">
              {/* New tab: the print view replaces the page otherwise. */}
              <a href={printHref} target="_blank" rel="noreferrer noopener">
                <Printer />
                {t('delivery.pdf')}
              </a>
            </Button>
            <Button asChild size="sm" variant="outline">
              <a href={docxHref} download>
                <FileDown />
                {t('delivery.docx')}
              </a>
            </Button>
          </div>
          <p className="text-2xs leading-relaxed text-muted-foreground">{t('delivery.pdfHint')}</p>
        </>
      )}

      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('delivery.pickTitle')}</DialogTitle>
            <DialogDescription>{t('delivery.pickDescription')}</DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2">
            <DownloadChoice
              title={t('delivery.pickGenerated')}
              description={t('delivery.pickGeneratedHelp')}
              icon={<Stamp aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
              href={docxHref}
              download
              onDone={() => setPickerOpen(false)}
            />
            <DownloadChoice
              title={t('delivery.pickSigned')}
              description={signedFileName ?? t('delivery.pickSignedHelp')}
              icon={<FileSignature aria-hidden className="size-4 shrink-0 text-success" />}
              href={signedUrl}
              onDone={() => setPickerOpen(false)}
              unavailableLabel={t('letterWorkflow.signedUnavailable')}
            />
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setPickerOpen(false)}>
              {t('actions.cancel')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ---- email ------------------------------------------------------ */}
      <div className="border-t border-border pt-4">
        {sent ? (
          <p
            role="status"
            className="flex items-center gap-2 text-sm font-medium text-foreground"
          >
            <CheckCircle2 aria-hidden className="size-4 text-accent" />
            {t('delivery.sent')}
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            <Button
              size="sm"
              onClick={() => setConfirming(true)}
              disabled={!emailConfigured || !recipientEmail}
            >
              <Mail />
              {t('delivery.email')}
            </Button>

            {/* States exactly why the button cannot be used. */}
            {!emailConfigured && (
              <p className="flex items-start gap-2 rounded-xl border border-dashed border-border px-3 py-2 text-xs leading-relaxed text-muted-foreground">
                <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                {t('delivery.notConfigured')}
              </p>
            )}
            {emailConfigured && !recipientEmail && (
              <p className="text-xs text-muted-foreground">{t('delivery.noRecipient')}</p>
            )}
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            {t('errors.generic')}
          </p>
        )}
      </div>

      <Dialog open={confirming} onOpenChange={(open) => !open && setConfirming(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('delivery.confirmTitle')}</DialogTitle>
            <DialogDescription>{t('delivery.confirmDescription')}</DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2 rounded-xl border border-border bg-secondary px-4 py-3">
            <span className="text-2xs font-semibold uppercase text-muted-foreground">
              {t('delivery.recipient')}
            </span>
            <span className="break-all text-sm font-medium">{recipientEmail}</span>
            <span className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Download aria-hidden className="size-3.5" />
              {t('delivery.attachmentNote')}
            </span>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)} disabled={pending}>
              {t('actions.cancel')}
            </Button>
            <Button loading={pending} onClick={send}>
              {t('delivery.confirmSend')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}


/**
 * One option in the download picker.
 *
 * Renders as a real link when the document exists and as an explained,
 * non-clickable row when it does not — a signed letter recorded while storage
 * was unreachable has a name but no bytes, and offering a dead link would be
 * worse than saying so.
 */
function DownloadChoice({
  title,
  description,
  icon,
  href,
  download,
  onDone,
  unavailableLabel,
}: {
  title: string;
  description: string;
  icon: React.ReactNode;
  href: string | null;
  download?: boolean;
  onDone: () => void;
  unavailableLabel?: string;
}) {
  const shell =
    'flex items-start gap-3 rounded-xl border border-border px-4 py-3 text-start transition-colors';

  if (!href) {
    return (
      <div className={`${shell} opacity-70`}>
        {icon}
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-medium">{title}</span>
          <span className="text-2xs leading-relaxed text-muted-foreground">
            {unavailableLabel ?? description}
          </span>
        </span>
      </div>
    );
  }

  return (
    <a
      href={href}
      {...(download ? { download: true } : { target: '_blank', rel: 'noreferrer noopener' })}
      onClick={onDone}
      className={`${shell} hover:border-accent/40 hover:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
    >
      {icon}
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-medium">{title}</span>
        <span className="truncate text-2xs text-muted-foreground">{description}</span>
      </span>
    </a>
  );
}
