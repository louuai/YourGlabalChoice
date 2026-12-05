'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, CircleDashed, Clock, FileWarning, Minus } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { DocumentViewer } from '@/features/documents/components/document-viewer';
import { ReviewPanel } from '@/features/documents/components/review-panel';
import { viewerKindFor } from '@/features/documents/viewer-kind';
import { cn } from '@/lib/utils';
import { getDocumentUrl } from '@/features/documents/server/url-actions';
import type { RequirementStatus } from '@/features/cases/requirements';

/**
 * THE DOSSIER WORKSPACE
 * =====================
 *
 * Every document in one place, and clicking one swaps the viewer WITHOUT a
 * navigation. That is the point of F5: an admin working a case reviews five
 * documents in a row, and five full page loads — each losing scroll position
 * and re-fetching the whole case — is what made the old flow feel like a CRUD
 * app rather than a workspace.
 *
 * WHY THIS IS A CLIENT COMPONENT AND THE PAGE IS NOT
 *
 * Only the selection is client state. The page stays a Server Component and
 * fetches everything once; this component receives a plain array and owns a
 * single `selectedId`. No data fetching happens here.
 *
 * Signed URLs arrive pre-minted in that array, one per document, each already
 * authorised server-side. The client never constructs a URL and never sees
 * `storage_path`. In mock mode every URL is null and the viewer says so.
 *
 * AFTER A DECISION
 *
 * `ReviewPanel` calls back rather than linking onward. We advance to the next
 * pending document immediately — the queue keeps moving — and `router.refresh()`
 * inside the panel re-runs the server component so the statuses in the rail
 * update. The reviewer never leaves the case.
 */

export type CaseDocument = {
  id: string;
  kind: string;
  status: RequirementStatus;
  fileName: string | null;
  mimeType: string | null;
  uploadedAt: string | null;
  rejectionReason: string | null;
  mandatory: boolean;
};

const ICON: Record<RequirementStatus, LucideIcon> = {
  approved: Check,
  pending: Clock,
  rejected: FileWarning,
  missing: Minus,
};

/**
 * Tone per status. Measured against the card background: `gold-deep` 5.67:1
 * and `destructive` 4.65:1 both clear AA. `text-success` is avoided — it
 * measures 3.70:1 on white — so a settled document reads as calm muted grey.
 */
const TONE: Record<RequirementStatus, string> = {
  approved: 'text-muted-foreground',
  pending: 'text-gold-deep',
  rejected: 'text-destructive',
  missing: 'text-muted-foreground/70',
};

export function CaseDocumentCenter({ documents }: { documents: CaseDocument[] }) {
  const t = useTranslations('crm');

  // Open on whatever needs attention first: the oldest pending document, then
  // a rejected one, then simply the first slot. An admin opening a case is
  // almost always here to clear the queue.
  const initial = useMemo(() => {
    const uploaded = documents.filter((d) => d.id);
    return (
      uploaded.find((d) => d.status === 'pending')?.id ??
      uploaded.find((d) => d.status === 'rejected')?.id ??
      uploaded[0]?.id ??
      null
    );
  }, [documents]);

  const [selectedId, setSelectedId] = useState<string | null>(initial);
  const selected = documents.find((d) => d.id === selectedId) ?? null;

  /**
   * SIGNED URLS ARE FETCHED FOR THE SELECTED DOCUMENT ONLY.
   *
   * The page used to arrive with one minted for every document — twelve round
   * trips on a six-document dossier, for files nobody had opened. Now the page
   * ships metadata and this asks for one URL when a document is selected.
   *
   * Resolved URLs are kept per document id, so moving back and forth through
   * the rail does not re-request one that is still on screen. They are not
   * persisted anywhere: a short-lived URL cached across a reload would be a
   * dead link.
   */
  const [urls, setUrls] = useState<Record<string, string | null>>({});
  const [loadingUrl, setLoadingUrl] = useState(false);

  const loadUrl = useCallback(async (documentId: string) => {
    setLoadingUrl(true);
    try {
      const formData = new FormData();
      formData.set('documentId', documentId);
      const result = await getDocumentUrl(formData);
      setUrls((current) => ({
        ...current,
        [documentId]: result.ok ? result.data.url : null,
      }));
    } finally {
      setLoadingUrl(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    if (selectedId in urls) return;
    void loadUrl(selectedId);
  }, [selectedId, urls, loadUrl]);

  function advance() {
    const next = documents.find((d) => d.status === 'pending' && d.id !== selectedId);
    if (next) setSelectedId(next.id);
  }

  return (
    <div className="grid gap-4 xl:grid-cols-12">
      {/* ---- rail: every document, always visible ---------------------- */}
      <nav aria-label={t('rail.title')} className="xl:col-span-3">
        <ul className="flex gap-2 overflow-x-auto pb-1 xl:flex-col xl:overflow-visible xl:pb-0">
          {documents.map((document) => {
            const Icon = ICON[document.status];
            const current = document.id === selectedId;
            const selectable = Boolean(document.id) && document.status !== 'missing';

            return (
              <li key={document.id || document.kind} className="shrink-0 xl:shrink">
                <button
                  type="button"
                  disabled={!selectable}
                  aria-current={current ? 'true' : undefined}
                  onClick={() => selectable && setSelectedId(document.id)}
                  className={cn(
                    'flex w-full min-w-[9.5rem] items-start gap-2.5 rounded-xl border px-3 py-2.5 text-start transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    current
                      ? 'border-accent/40 bg-accent-soft'
                      : 'border-border bg-card hover:bg-secondary/70',
                    !selectable && 'cursor-not-allowed opacity-70 hover:bg-card',
                  )}
                >
                  <Icon aria-hidden className={cn('mt-0.5 size-3.5 shrink-0', TONE[document.status])} />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate text-sm font-medium">
                      {t(`documentKind.${document.kind}`)}
                      {document.mandatory && document.status === 'missing' && (
                        <span aria-hidden className="text-destructive"> *</span>
                      )}
                    </span>
                    {/* Status in words, never colour alone. */}
                    <span className={cn('text-2xs', TONE[document.status])}>
                      {t(`dossier.status.${document.status}`)}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* ---- viewer ---------------------------------------------------- */}
      <div className="xl:col-span-6">
        {selected ? (
          <DocumentViewer
            // `key` forces a fresh viewer per document so zoom and rotation do
            // not carry over from the previous one.
            key={selected.id}
            url={urls[selected.id] ?? null}
            loading={loadingUrl && !(selected.id in urls)}
            kind={viewerKindFor(selected.mimeType ?? '')}
            fileName={selected.fileName ?? t(`documentKind.${selected.kind}`)}
          />
        ) : (
          <div className="flex min-h-[18rem] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border p-8 text-center">
            <CircleDashed aria-hidden className="size-6 text-muted-foreground" />
            <p className="text-sm font-medium">{t('dossier.nothingUploaded')}</p>
            <p className="max-w-prose text-xs text-muted-foreground">
              {t('dossier.nothingUploadedBody')}
            </p>
          </div>
        )}
      </div>

      {/* ---- decision -------------------------------------------------- */}
      <div className="xl:col-span-3">
        {selected ? (
          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
            <div className="flex flex-col gap-1">
              <span className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                {t('reviewPanel.title')}
              </span>
              <span className="truncate text-sm font-medium">
                {t(`documentKind.${selected.kind}`)}
              </span>
            </div>
            <ReviewPanel
              key={selected.id}
              documentId={selected.id}
              status={selected.status === 'missing' ? 'pending' : selected.status}
              rejectionReason={selected.rejectionReason}
              nextPendingHref={null}
              onReviewed={advance}
            />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{t('dossier.selectDocument')}</p>
        )}
      </div>
    </div>
  );
}
