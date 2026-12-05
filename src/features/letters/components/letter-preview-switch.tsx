'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { FileSignature, FileText } from 'lucide-react';
import { DocumentViewer } from '@/features/documents/components/document-viewer';
import { viewerKindFor } from '@/features/documents/viewer-kind';
import { cn } from '@/lib/utils';

/**
 * TEMPLATE PREVIEW ↔ THE SIGNED DOCUMENT
 * ======================================
 *
 * Two different things share this space, and conflating them would be a real
 * problem:
 *
 *   · the PREVIEW is generated from the client's template plus this student's
 *     record. It shows what the letter will look like. It is not signed, and
 *     it says so.
 *   · the SIGNED DOCUMENT is the file the admin uploaded after the student
 *     returned it — the actual paper, carrying both signatures.
 *
 * The switch only appears once that file exists. Before then there is nothing
 * to switch to, and a disabled tab inviting a click on a document nobody has
 * produced would be worse than no tab: it suggests the signed copy is
 * somewhere in the system when it is not.
 *
 * The signed view reuses `DocumentViewer` — the same component the case
 * document centre uses — so zoom, rotation, PDF vs image handling and the
 * "storage unavailable" state are one implementation rather than two.
 *
 * THE URL IS MINTED SERVER-SIDE. This component receives a short-lived signed
 * URL and never a storage path; it cannot construct one.
 */
export function LetterPreviewSwitch({
  preview,
  signedUrl,
  signedFileName,
  signedMimeType,
  notice,
}: {
  /** The generated template preview, rendered by the server component. */
  preview: React.ReactNode;
  /** Short-lived signed URL for the returned document. Null until uploaded. */
  signedUrl: string | null;
  signedFileName: string | null;
  signedMimeType: string | null;
  /** The "this is not a signed document" caption for the preview tab. */
  notice: string;
}) {
  const t = useTranslations('crm');
  const [view, setView] = useState<'preview' | 'signed'>('preview');

  const hasSigned = Boolean(signedFileName);
  const showingSigned = hasSigned && view === 'signed';

  return (
    <div className="flex flex-col gap-4">
      {hasSigned && (
        <div
          role="tablist"
          aria-label={t('letters.previewTitle')}
          className="inline-flex gap-1 self-start rounded-full border border-border bg-secondary/60 p-1"
        >
          {(['preview', 'signed'] as const).map((option) => {
            const active = view === option;
            const Icon = option === 'preview' ? FileText : FileSignature;
            return (
              <button
                key={option}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setView(option)}
                className={cn(
                  'flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'bg-card text-foreground shadow-soft'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon aria-hidden className="size-3.5" />
                {t(`letters.view.${option}`)}
              </button>
            );
          })}
        </div>
      )}

      {/* The caption changes with the view: the preview is a mock-up and must
          keep saying so; the signed copy is the real document. */}
      <p className="text-xs leading-relaxed text-muted-foreground">
        {showingSigned ? t('letters.view.signedNotice') : notice}
      </p>

      {showingSigned ? (
        <DocumentViewer
          url={signedUrl}
          kind={viewerKindFor(signedMimeType ?? '')}
          fileName={signedFileName ?? t('letters.view.signed')}
        />
      ) : (
        preview
      )}
    </div>
  );
}
