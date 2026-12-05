import { getTranslations } from 'next-intl/server';
import { FolderOpen } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { DataTable, Td, Th, Tr } from '@/components/dashboard/data-table';
import { Link } from '@/i18n/navigation';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Locale } from '@/i18n/routing';
import type { DocumentStatus, StoredDocument } from '@/types';

/**
 * What a document row is allowed to know about itself.
 *
 * Narrower than `StoredDocument` on purpose. The stored record carries
 * `storage_path`, `uploaded_by` and `reviewed_by`; none of them is rendered,
 * and a component that never receives them cannot leak them — including into
 * the React Server Components payload, which serialises props.
 *
 * `toDocumentRow` is the only way to build one, so narrowing cannot be
 * forgotten at a call site.
 */
export type DocumentRow = {
  id: string;
  file_name: string;
  kind: StoredDocument['kind'];
  status: DocumentStatus;
  created_at: string;
  rejection_reason: string | null;
};

export function toDocumentRow(document: StoredDocument): DocumentRow {
  return {
    id: document.id,
    file_name: document.file_name,
    kind: document.kind,
    status: document.status,
    created_at: document.created_at,
    rejection_reason: document.rejection_reason,
  };
}

const TONE: Record<DocumentStatus, 'warning' | 'success' | 'destructive'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'destructive',
};

/**
 * THE STUDENT'S DOCUMENTS, AS A WORK SURFACE
 *
 * Shared by the student detail and application detail screens so the two
 * cannot drift — one definition of what a document row looks like and what
 * you can do with it.
 *
 * Pending rows carry a subtle gold tint and a leading marker. That is enough
 * to draw the eye down a list of ten without turning the table into a warning
 * screen; the status badge still states the word, so the emphasis is never
 * carrying the meaning by itself.
 *
 * A rejected row shows its reason inline. An admin looking at "rejected" and
 * having to click through to find out why is the single most common source of
 * "why was this refused?" support traffic.
 *
 * `storage_path` is never rendered and no download link is minted: the bucket
 * is private and issuing signed URLs is its own piece of work. The action
 * points at the review route, which F3 will build out.
 */
export async function DocumentTable({
  documents,
  locale,
  reviewHref,
  emptyTitle,
  emptyBody,
  emptyAction,
}: {
  documents: DocumentRow[];
  locale: Locale;
  /** Builds the per-row review target. */
  reviewHref: (documentId: string) => string;
  emptyTitle: string;
  emptyBody: string;
  emptyAction?: React.ReactNode;
}) {
  const t = await getTranslations('crm');

  if (documents.length === 0) {
    return (
      <EmptyState
        icon={FolderOpen}
        title={emptyTitle}
        description={emptyBody}
        size="sm"
        action={emptyAction}
      />
    );
  }

  // Pending first — the rows that need a decision should not be buried under
  // ones already settled.
  const ordered = [...documents].sort((a, b) => {
    const weight = (s: DocumentStatus) => (s === 'pending' ? 0 : s === 'rejected' ? 1 : 2);
    return weight(a.status) - weight(b.status) || b.created_at.localeCompare(a.created_at);
  });

  return (
    <DataTable
      className="-mx-6"
      head={
        <tr>
          <Th>{t('columns.document')}</Th>
          <Th>{t('columns.kind')}</Th>
          <Th>{t('columns.status')}</Th>
          <Th>{t('columns.uploaded')}</Th>
          <Th className="text-end">{t('columns.action')}</Th>
        </tr>
      }
    >
      {ordered.map((document) => (
        <Tr
          key={document.id}
          className={cn(document.status === 'pending' && 'bg-gold-soft/40')}
        >
          <Td>
            <span className="flex items-center gap-2">
              {document.status === 'pending' && (
                <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-gold" />
              )}
              <span className="font-medium">{document.file_name}</span>
            </span>
          </Td>
          <Td className="whitespace-nowrap text-muted-foreground">
            {t(`documentKind.${document.kind}`)}
          </Td>
          <Td>
            <div className="flex flex-col gap-1">
              <Badge variant={TONE[document.status]} size="sm" className="w-fit">
                {t(`documentStatus.${document.status}`)}
              </Badge>
              {document.status === 'rejected' && document.rejection_reason && (
                <span className="max-w-[32ch] text-xs leading-snug text-muted-foreground">
                  {document.rejection_reason}
                </span>
              )}
            </div>
          </Td>
          <Td className="whitespace-nowrap text-muted-foreground">
            {formatDate(document.created_at, locale)}
          </Td>
          <Td className="text-end">
            <Button
              asChild
              size="sm"
              variant={document.status === 'pending' ? 'outline' : 'ghost'}
            >
              <Link href={reviewHref(document.id)}>
                {document.status === 'pending' ? t('documents.review') : t('actions.open')}
              </Link>
            </Button>
          </Td>
        </Tr>
      ))}
    </DataTable>
  );
}
