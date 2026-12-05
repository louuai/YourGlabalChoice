'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  FileQuestion,
  Loader2,
  Maximize2,
  RotateCw,
  ZoomIn,
  ZoomOut,
  RefreshCw,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { ViewerKind } from '../viewer-kind';

/**
 * DOCUMENT VIEWER
 *
 * Renders whatever the reviewer needs to look at before deciding. Three cases,
 * and the third is the honest one:
 *
 *  · PDF   — an <iframe> pointed at a short-lived signed URL. The browser's
 *            own PDF viewer handles paging, scrolling and text selection, and
 *            it is far better at it than anything worth hand-rolling. No PDF
 *            library is shipped to the client; that would be megabytes of
 *            JavaScript to reproduce something already installed.
 *  · Image — an <img>, with zoom and rotate. Rotate matters: phone photos of
 *            diplomas arrive sideways constantly.
 *  · Neither, or no URL at all — a stated "preview unavailable" panel. This is
 *            what mock mode always shows, because there is no storage bucket
 *            behind the fixtures and fabricating a preview would make the
 *            workspace look finished when it is not wired.
 *
 * ON THE SIGNED URL
 *
 * It arrives as a prop, minted server-side, and expires in sixty seconds. The
 * component never constructs it, never sees `storage_path`, and cannot refresh
 * it by itself — an expired preview offers a reload button that re-runs the
 * server component. That is deliberate: a URL the client could regenerate at
 * will would be a permanent handle on a private object.
 */
export function DocumentViewer({
  url,
  kind,
  fileName,
  className,
  loading = false,
}: {
  /** Short-lived signed URL, or null when storage is unavailable. */
  url: string | null;
  kind: ViewerKind;
  fileName: string;
  className?: string;
  /**
   * The URL is still being minted for this document.
   *
   * Distinct from `url === null`, which means storage has no object behind the
   * record. Without this the viewer would show "preview unavailable" for the
   * moment between selecting a document and its URL arriving — telling the
   * reviewer the file is missing when it is merely on its way.
   */
  loading?: boolean;
}) {
  const t = useTranslations('crm');
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);

  const canManipulate = kind === 'image' && url !== null;

  return (
    <div className={cn('flex flex-col overflow-hidden rounded-2xl border border-border', className)}>
      {/* ---- toolbar --------------------------------------------------- */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-secondary/60 px-3 py-2">
        <span className="min-w-0 truncate text-xs font-medium" title={fileName}>
          {fileName}
        </span>

        <div className="flex shrink-0 items-center gap-1">
          {canManipulate && (
            <>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('viewer.zoomOut')}
                onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))}
                disabled={zoom <= 0.5}
              >
                <ZoomOut aria-hidden />
              </Button>
              <span className="tabular w-12 text-center text-2xs text-muted-foreground">
                {Math.round(zoom * 100)}%
              </span>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('viewer.zoomIn')}
                onClick={() => setZoom((z) => Math.min(3, Math.round((z + 0.25) * 100) / 100))}
                disabled={zoom >= 3}
              >
                <ZoomIn aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('viewer.rotate')}
                onClick={() => setRotation((r) => (r + 90) % 360)}
              >
                <RotateCw aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('viewer.reset')}
                onClick={() => {
                  setZoom(1);
                  setRotation(0);
                }}
              >
                <RefreshCw aria-hidden />
              </Button>
            </>
          )}

          {url && (
            // Opens the signed URL in a new tab for a full-window look. Not a
            // download link — the URL dies in under a minute either way.
            <Button asChild variant="ghost" size="icon" aria-label={t('viewer.fullscreen')}>
              <a href={url} target="_blank" rel="noreferrer noopener">
                <Maximize2 aria-hidden />
              </a>
            </Button>
          )}
        </div>
      </div>

      {/* ---- surface ---------------------------------------------------- */}
      <div className="relative min-h-[24rem] flex-1 bg-muted/40 xl:min-h-[38rem]">
        {loading ? (
          <Loading />
        ) : url === null || kind === 'unsupported' ? (
          <Unavailable reason={url === null ? 'noStorage' : 'unsupportedType'} />
        ) : kind === 'pdf' ? (
          <iframe
            src={url}
            title={t('viewer.pdfTitle', { name: fileName })}
            className="absolute inset-0 size-full"
          />
        ) : (
          <div className="absolute inset-0 overflow-auto p-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- a signed,
                expiring URL cannot be optimised by next/image, which would
                need to fetch and cache it server-side. */}
            <img
              src={url}
              alt={t('viewer.imageAlt', { name: fileName })}
              className="mx-auto max-w-none origin-center transition-transform duration-200"
              style={{
                transform: `scale(${zoom}) rotate(${rotation}deg)`,
                width: `${100 * Math.min(zoom, 1)}%`,
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * The state that says "there is nothing to show you", and says why.
 *
 * Never a broken image icon and never an empty grey box — a reviewer who
 * cannot tell the difference between "this file is corrupt" and "previews are
 * not wired up yet" will either approve blind or escalate.
 */
/** Shown while the signed URL for the selected document is being minted. */
function Loading() {
  const t = useTranslations('crm');
  return (
    <div className="flex min-h-[18rem] flex-col items-center justify-center gap-3 p-8 text-center">
      <Loader2 aria-hidden className="size-5 animate-spin text-muted-foreground" />
      <p className="text-sm text-muted-foreground">{t('viewer.loading')}</p>
    </div>
  );
}

function Unavailable({ reason }: { reason: 'noStorage' | 'unsupportedType' }) {
  const t = useTranslations('crm');

  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-8 text-center">
      <FileQuestion aria-hidden className="size-8 text-muted-foreground" />
      <p className="text-sm font-medium">{t('viewer.unavailableTitle')}</p>
      <p className="max-w-prose text-xs leading-relaxed text-muted-foreground">
        {t(`viewer.${reason}`)}
      </p>
    </div>
  );
}

