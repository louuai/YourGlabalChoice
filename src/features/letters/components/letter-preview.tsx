import Image from 'next/image';
import { QrCode } from '@/components/shared/qr-code';
import { letterTemplate as T } from '@/config/letter-template';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Locale } from '@/i18n/routing';
import type { LetterDetail } from '@/lib/data/types';

/**
 * OFFICIAL ADMISSION & ACCEPTANCE LETTER
 *
 * A faithful rendering of the client's own document
 * (`public/media/admission_confirmation.docx`), with the student's details
 * filled in from their record instead of written by hand.
 *
 * WHAT CHANGED FROM THE PAPER FORM
 *
 * Only the blanks. Every heading, condition, figure and signature block is the
 * client's text, transcribed in `config/letter-template.ts` — see that file
 * before altering any wording. The letterhead and the agency mark are the two
 * images extracted byte-identically from the .docx.
 *
 * THE TWO SIGNATURE BLOCKS
 *
 * The document is a two-party instrument: the agency issues it, and the
 * student acknowledges it. Both blocks are rendered, always. Dropping the
 * student block would turn a mutual acknowledgement into a one-sided notice.
 *
 * ON IDENTITY DATA
 *
 * This is the one surface in the entire admin interface that renders
 * `passport_number` and `date_of_birth`, because the official letter has
 * fields for them and a letter issued with those lines blank is not usable for
 * a visa application. Everywhere else they remain hidden. When the record does
 * not carry a value, the line renders as the same ruled blank the paper form
 * has — never as an invented value.
 *
 * ON THE SEAL
 *
 * Not supplied yet. The seal area is a marked placeholder until the client
 * provides the asset. Nothing here claims the document is signed or sealed.
 */

/** A filled value, or the ruled blank the paper form uses. */
function FieldValue({ value, className }: { value: string | null; className?: string }) {
  if (value) {
    return <span className={cn('text-[0.8rem] font-medium text-black', className)}>{value}</span>;
  }
  return (
    <span
      aria-label="blank"
      className={cn('mt-2 block h-px w-full bg-neutral-400', className)}
    />
  );
}

export async function LetterPreview({
  detail,
  locale,
  verificationUrl,
  className,
}: {
  detail: LetterDetail;
  locale: Locale;
  /** Full public URL. Null for a draft, which has no verification yet. */
  verificationUrl: string | null;
  className?: string;
}) {
  const { letter, student } = detail;
  const ycgSignedAt = letter.ycg_signed_at;

  // The document's own reference format, seeded from the letter reference so
  // it is stable and traceable back to the record.
  const refSuffix = letter.reference.split('-').pop() ?? letter.reference;
  const issuedOn = letter.issued_at ? formatDate(letter.issued_at, locale) : null;

  return (
    <article
      className={cn(
        // A4 proportion so the preview matches the printed sheet.
        'mx-auto aspect-[1/1.414] w-full max-w-[46rem] overflow-y-auto bg-white text-black shadow-premium',
        className,
      )}
    >
      <div className="flex min-h-full flex-col px-10 py-8">
        {/* ---- institutional letterhead -------------------------------- */}
        <Image
          src={T.assets.institutionLetterhead}
          alt="Bukhara State Medical Institute — Ministry of Health of the Republic of Uzbekistan"
          width={972}
          height={330}
          className="mx-auto h-auto w-full max-w-[30rem]"
          priority={false}
        />

        {/* ---- agency identity ----------------------------------------- */}
        <div className="mt-5 flex items-center gap-3 border-b-2 border-[#0B3A6F] pb-3">
          <Image
            src={T.assets.agencyMark}
            alt={`${T.organisation.name} ${T.organisation.subtitle}`}
            width={1140}
            height={1280}
            className="h-10 w-auto"
          />
          <div className="min-w-0 leading-tight">
            <p className="text-sm font-bold tracking-[0.14em] text-[#0B3A6F]">
              {T.organisation.name}
            </p>
            <p className="text-[0.6rem] font-semibold uppercase tracking-[0.1em] text-neutral-700">
              {T.organisation.subtitle}
            </p>
            <p className="mt-0.5 text-[0.55rem] text-neutral-600">
              {T.organisation.tagline} · {T.organisation.email} · {T.organisation.web}
            </p>
          </div>
        </div>

        {/* ---- reference and date -------------------------------------- */}
        <div className="mt-4 flex flex-wrap justify-between gap-2 text-[0.7rem]">
          <span>
            <span className="font-semibold">{T.fieldLabels.refNo}</span>{' '}
            <span className="font-mono">
              {T.referencePrefix}
              {refSuffix}
            </span>
          </span>
          <span>
            <span className="font-semibold">{T.fieldLabels.date}</span>{' '}
            {issuedOn ?? <span className="inline-block w-28 border-b border-neutral-400" />}
          </span>
        </div>

        {/* ---- title --------------------------------------------------- */}
        <h2 className="mt-6 text-center text-[0.95rem] font-bold uppercase tracking-[0.06em] text-[#0B3A6F]">
          {T.title}
        </h2>

        <p className="mt-4 text-justify text-[0.7rem] leading-relaxed">{T.preamble}</p>

        {/* ---- student particulars ------------------------------------- */}
        <dl className="mt-5 grid grid-cols-1 gap-x-8 gap-y-3 border-y border-neutral-300 py-4 sm:grid-cols-2">
          <div>
            <dt className="text-[0.62rem] font-semibold uppercase text-neutral-600">
              {T.fieldLabels.fullName}
            </dt>
            <dd><FieldValue value={student.full_name} /></dd>
          </div>
          <div>
            <dt className="text-[0.62rem] font-semibold uppercase text-neutral-600">
              {T.fieldLabels.dateOfBirth}
            </dt>
            <dd>
              <FieldValue
                value={student.date_of_birth ? formatDate(student.date_of_birth, locale) : null}
              />
            </dd>
          </div>
          <div>
            <dt className="text-[0.62rem] font-semibold uppercase text-neutral-600">
              {T.fieldLabels.nationality}
            </dt>
            <dd><FieldValue value={student.nationality} /></dd>
          </div>
          <div>
            <dt className="text-[0.62rem] font-semibold uppercase text-neutral-600">
              {T.fieldLabels.passport}
            </dt>
            {/* The only place in the product that renders this field. */}
            <dd><FieldValue value={detail.passportNumber} /></dd>
          </div>
          <div>
            <dt className="text-[0.62rem] font-semibold uppercase text-neutral-600">
              {T.fieldLabels.program}
            </dt>
            <dd><FieldValue value={T.program} /></dd>
          </div>
          <div>
            <dt className="text-[0.62rem] font-semibold uppercase text-neutral-600">
              {T.fieldLabels.academicYear}
            </dt>
            <dd><FieldValue value={letter.academic_year || T.academicYear} /></dd>
          </div>
        </dl>

        <p className="mt-4 text-justify text-[0.7rem] leading-relaxed">{T.confirmation}</p>

        {/* ---- conditions ---------------------------------------------- */}
        <ol className="mt-3 flex list-decimal flex-col gap-2 ps-5 text-[0.68rem] leading-relaxed">
          {T.conditions.map((condition) => (
            <li key={condition.label} className="text-justify">
              <span className="font-semibold">{condition.label}:</span> {condition.text}
            </li>
          ))}
        </ol>

        <p className="mt-4 text-justify text-[0.68rem] leading-relaxed">{T.acknowledgement}</p>

        {/* ---- the two signature blocks -------------------------------- */}
        <div className="mt-auto grid grid-cols-1 gap-8 pt-8 sm:grid-cols-2">
          {/* 1 — agency */}
          <section className="flex flex-col gap-2">
            <h3 className="text-[0.62rem] font-bold uppercase tracking-[0.04em] text-[#0B3A6F]">
              {T.signatures.agency.heading}
            </h3>
            <p className="text-[0.68rem] font-semibold">{T.signatures.agency.party}</p>
            <p className="text-[0.6rem] text-neutral-600">{T.signatures.agency.role}</p>

            {/*
              THE SEAL IS APPLIED ONLY ONCE YCG HAS SIGNED.

              A draft renders the empty box. Stamping an unsigned document
              would produce something that looks issued and is not — and that
              is the artefact that gets forwarded to an embassy. The guard is
              the letter's own `ycg_signed_at`, not a prop the caller chooses.
            */}
            {ycgSignedAt && T.assets.agencySeal ? (
              <div className="mt-2 flex h-16 items-center justify-center">
                <Image
                  src={T.assets.agencySeal}
                  alt="Your Choice Global official seal"
                  width={360}
                  height={367}
                  className="h-16 w-auto object-contain"
                />
              </div>
            ) : (
              <div className="mt-2 flex h-16 items-center justify-center rounded border border-dashed border-neutral-400">
                <span className="text-[0.55rem] uppercase tracking-[0.08em] text-neutral-500">
                  Seal applied on signature
                </span>
              </div>
            )}

            <span className="mt-1 block h-px w-full bg-neutral-500" />
            <p className="text-[0.55rem] text-neutral-600">{T.signatures.agency.caption}</p>
            <p className="text-[0.55rem] text-neutral-600">
              {T.fieldLabels.date} {issuedOn ?? '____ / ____ / ______'}
            </p>
          </section>

          {/* 2 — student */}
          <section className="flex flex-col gap-2">
            <h3 className="text-[0.62rem] font-bold uppercase tracking-[0.04em] text-[#0B3A6F]">
              {T.signatures.student.heading}
            </h3>
            <p className="text-[0.6rem] text-neutral-600">
              {T.fieldLabels.studentName}{' '}
              <span className="font-semibold text-black">{student.full_name}</span>
            </p>
            <p className="text-[0.6rem] text-neutral-600">{T.signatures.student.role}</p>

            <div className="mt-2 flex h-16 items-center justify-center rounded border border-dashed border-neutral-400">
              <span className="text-[0.55rem] uppercase tracking-[0.08em] text-neutral-500">
                Signed on arrival
              </span>
            </div>

            <span className="mt-1 block h-px w-full bg-neutral-500" />
            <p className="text-[0.55rem] text-neutral-600">{T.signatures.student.caption}</p>
            <p className="text-[0.55rem] text-neutral-600">
              {T.fieldLabels.date} ____ / ____ / ______
            </p>
          </section>
        </div>

        {/* ---- verification -------------------------------------------- */}
        <div className="mt-6 flex items-end justify-between gap-4 border-t border-neutral-300 pt-4">
          <p className="max-w-[26rem] text-[0.55rem] leading-snug text-neutral-600">
            Scan to confirm this letter is recorded by {T.organisation.name} and has not been
            withdrawn. This is a record check, not a digital signature.
          </p>
          {verificationUrl ? (
            <QrCode value={verificationUrl} size={68} title="Verification QR code" />
          ) : (
            <div className="flex size-[68px] shrink-0 items-center justify-center rounded border border-dashed border-neutral-400">
              <span className="px-1 text-center text-[0.5rem] leading-tight text-neutral-500">
                QR on issue
              </span>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
