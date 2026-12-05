'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { MoreHorizontal, Mail, Stamp, FolderDown, FolderOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';

/**
 * CASE ACTIONS
 *
 * One menu instead of a row of buttons. The header already carries the primary
 * path (open application); everything else that operates on the whole case
 * lives here, so the header stays readable at every width.
 *
 * ON "DOWNLOAD COMPLETE DOSSIER"
 *
 * The packaging is REAL and server-side: `features/cases/export/dossier.ts`
 * assembles the archive in a fixed order on the ZIP writer built for the
 * letter export, and `/api/cases/[id]/dossier` streams it back.
 *
 * What is missing is bytes, not code. Every document's object lives in a
 * Supabase Storage bucket that is not connected in this environment, so
 * `documents.download()` returns null and the packager REFUSES rather than
 * shipping an archive that looks complete and contains nothing. The button
 * therefore attempts the download and reports exactly what came back — a 409
 * naming the documents it could not read — instead of pretending in either
 * direction.
 *
 * The moment Storage is live the same button produces the real archive with no
 * change here.
 */
export function CaseActions({
  studentId,
  studentEmail,
  letterHref,
  hasLetter,
}: {
  studentId: string;
  studentEmail: string | null;
  letterHref: string;
  hasLetter: boolean;
}) {
  const t = useTranslations('crm');
  const [dossierOpen, setDossierOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  /**
   * Fetch rather than a plain link, because the interesting outcome is the
   * failure: a link would navigate to a JSON error page and lose the case.
   * On success the blob is saved client-side and the dialog closes.
   */
  async function download() {
    setDownloading(true);
    setUnavailable(false);
    try {
      const response = await fetch(`/api/cases/${studentId}/dossier`);
      if (!response.ok) {
        setUnavailable(true);
        return;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download =
        response.headers.get('Content-Disposition')?.match(/filename="(.+)"/)?.[1] ??
        'dossier.zip';
      anchor.click();
      URL.revokeObjectURL(url);
      setDossierOpen(false);
    } catch {
      setUnavailable(true);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={t('caseActions.menu')}>
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuItem asChild>
            <a href="#documents">
              <FolderOpen aria-hidden className="size-4" />
              {t('actions.reviewDocuments')}
            </a>
          </DropdownMenuItem>

          <DropdownMenuItem asChild>
            <Link href={hasLetter ? letterHref : routes.admin.letters}>
              <Stamp aria-hidden className="size-4" />
              {hasLetter ? t('letterSection.view') : t('detail.letter')}
            </Link>
          </DropdownMenuItem>

          {studentEmail && (
            <DropdownMenuItem asChild>
              <a href={`mailto:${studentEmail}`}>
                <Mail aria-hidden className="size-4" />
                {t('caseActions.contactStudent')}
              </a>
            </DropdownMenuItem>
          )}

          <DropdownMenuSeparator />

          <DropdownMenuItem onSelect={() => setDossierOpen(true)}>
            <FolderDown aria-hidden className="size-4" />
            {t('caseActions.downloadDossier')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={dossierOpen} onOpenChange={setDossierOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('caseActions.dossierTitle')}</DialogTitle>
            <DialogDescription>{t('caseActions.dossierDescription')}</DialogDescription>
          </DialogHeader>

          {/* The archive's layout, stated before the download so the operator
              knows what they are about to send to a university. */}
          <div className="rounded-xl border border-dashed border-border bg-secondary px-4 py-3">
            <p className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
              {t('caseActions.dossierContents')}
            </p>
            <ul className="tabular mt-2 flex flex-col gap-1 font-mono text-2xs text-muted-foreground">
              <li>Student/</li>
              <li>Application/</li>
              <li>Documents/</li>
              <li>Admission/</li>
            </ul>
          </div>

          {unavailable && (
            <p role="alert" className="text-xs leading-relaxed text-destructive">
              {t('caseActions.dossierUnavailable')}
            </p>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setDossierOpen(false)} disabled={downloading}>
              {t('actions.cancel')}
            </Button>
            <Button variant="primary" loading={downloading} onClick={download}>
              <FolderDown aria-hidden />
              {t('caseActions.dossierDownload')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
