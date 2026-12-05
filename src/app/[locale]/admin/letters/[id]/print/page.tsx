import { notFound } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import { absoluteUrl } from '@/lib/utils';
import { LetterPreview } from '@/features/letters/components/letter-preview';
import { PrintTrigger } from '@/features/letters/components/print-trigger';
import type { Locale } from '@/i18n/routing';

export const dynamic = 'force-dynamic';

/**
 * PRINT / PDF VIEW
 *
 * The letter alone, on a white page, with no dashboard chrome — and the print
 * dialog opened automatically. "Save as PDF" in that dialog produces the PDF.
 *
 * WHY THIS RATHER THAN A PDF LIBRARY
 *
 * The PDF must look exactly like the letter. A server-side generator
 * (Puppeteer, react-pdf, pdf-lib) means either shipping a headless browser or
 * rebuilding the layout a second time in a different rendering model — and the
 * second copy drifts from the first the moment anyone edits the letter. The
 * browser already renders this document correctly and already has a
 * high-quality PDF writer; using it keeps exactly one definition of what the
 * letter looks like.
 *
 * The trade-off is honest: the operator picks "Save as PDF" in a dialog rather
 * than getting a file straight from a button. If you later need PDFs generated
 * unattended — emailed automatically, archived on issue — that needs a real
 * generator, and it belongs on the server where a headless browser can run.
 *
 * Draft letters are refused here for the same reason they are refused for
 * DOCX: an unissued document must not leave the system looking final.
 */
export default async function LetterPrintPage({
  params,
}: {
  params: Promise<{ locale: Locale; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const user = await requireRole('admin');
  const repos = getRepositories();
  const detail = await repos.letters.getById(repositoryContext(user), id);

  if (!detail || detail.letter.status === 'draft') notFound();

  const verificationUrl = detail.verificationReference
    ? absoluteUrl(`/verify/${detail.verificationReference}`)
    : null;

  return (
    <main className="min-h-screen bg-neutral-200 p-0 print:bg-white print:p-0">
      <PrintTrigger />
      {/*
        `print:max-w-none` and `print:shadow-none` strip the on-screen framing
        so the sheet meets the paper edge-to-edge.
      */}
      <div className="mx-auto max-w-[46rem] py-6 print:max-w-none print:py-0">
        <LetterPreview
          detail={detail}
          locale={locale}
          verificationUrl={verificationUrl}
          className="print-sheet print:aspect-auto print:max-w-none print:overflow-visible print:shadow-none"
        />
      </div>
    </main>
  );
}
