import 'server-only';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { readSeal, SEAL_PIXELS } from '@/features/letters/export/seal';

/**
 * THE CONTRACT — THE CLIENT'S OWN PDF, WITH THE BLANKS FILLED
 * ===========================================================
 *
 * This fills `public/media/contract your choice final (1).pdf` in place. Every
 * byte of the design is the client's: the four "Your Choice" marks, the BSMI
 * emblem under the masthead, the diagonal watermark, the fonts, the margins,
 * the pagination. Nothing is redrawn and nothing is approximated.
 *
 * THIS REPLACES A REBUILD, AND THE REBUILD WAS THE WRONG CALL
 *
 * The first version transcribed the wording verbatim and then laid it out
 * again in Helvetica on blank A4. The words were exact; the document was not.
 * The logos, the emblem and the watermark were simply gone, and the brief was
 * "the same thing" — so a faithful copy of the text was still the wrong
 * artefact. The letter export has always filled the client's original .docx
 * for exactly this reason; the contract now does the same with their PDF.
 *
 * WHAT WENT WITH THE REBUILD
 *
 * `config/contract-template.ts` (a verbatim transcription), the HTML preview
 * that rendered it, and the .docx exporter that laid it out again are all
 * gone. None of them could carry the client's design, and each was a second
 * place the contract's wording could drift from the file the business signs.
 * There is now exactly one contract: the client's PDF.
 *
 * HOW THE POSITIONS WERE OBTAINED
 *
 * `pdftotext -bbox-layout` on the source, which reports every word's box in
 * points from the TOP-LEFT of a 595×841 page. pdf-lib measures from the
 * BOTTOM-LEFT, hence `fromTop`. The constants below are those measurements,
 * not guesses, and each names the ruled blank it lands in.
 *
 * IF THE CLIENT SUPPLIES A NEW CONTRACT, these coordinates must be re-measured
 * — a changed line height moves every field under it. `tests/contract-pdf.ts`
 * fails loudly if the source file's page count or size changes, which is the
 * cheapest signal that the measurements need redoing.
 */

/**
 * The nine values page 1 can carry, plus the seal gate.
 *
 * Every one except the name, the email and the agreement number is nullable,
 * and null simply leaves the paper form's ruled blank — never an invented
 * value. There is no `courseOfStudy`: nothing in the schema means it, so it is
 * always completed by hand.
 */
export type ContractFields = {
  /** Agreement № — `applications.reference`, e.g. YCG-2026-000012. */
  agreementNumber: string;
  /** Day of the month the contract was generated, e.g. "14". */
  day: string | null;
  /** Month name the contract was generated, e.g. "August". */
  month: string | null;
  fullName: string;
  nationality: string | null;
  passportNumber: string | null;
  speciality: string | null;
  phone: string | null;
  email: string;
  /**
   * Whether YCG has signed. Drives the seal, and nothing else.
   *
   * Passed in rather than derived here so the gate stays with the record: the
   * route reads `contract_ycg_signed_at` and answers this question once, and
   * no renderer can decide to stamp a document on its own.
   */
  ycgSigned: boolean;
};

/** The source document. Its design is the design; nothing here redraws it. */
const SOURCE = path.join(
  process.cwd(),
  'public',
  'media',
  'contract your choice final (1).pdf',
);

/** The page geometry the coordinates below were measured against. */
export const SOURCE_PAGE = { width: 595, height: 841, pages: 5 } as const;

/** pdftotext measures from the top; pdf-lib draws from the bottom. */
const fromTop = (y: number) => SOURCE_PAGE.height - y;

/**
 * Where each value goes, measured from the source.
 *
 * `x` is the left edge of the ruled blank plus a small inset so the text sits
 * ON the rule rather than starting exactly at its first underscore. `y` is the
 * text baseline.
 */
const FIELDS = {
  /** "Agreement № ___________" */
  agreementNumber: { page: 0, x: 316, y: fromTop(312.5) },
  /** "on this ______ day of ____________, 202…" */
  day: { page: 0, x: 296, y: fromTop(339.5) },
  month: { page: 0, x: 360, y: fromTop(339.5) },
  /** "2. Student:____ a citizen of ____" */
  fullName: { page: 0, x: 98, y: fromTop(482.3) },
  nationality: { page: 0, x: 392, y: fromTop(482.3) },
  /** "Passport number: ____" */
  passportNumber: { page: 0, x: 144, y: fromTop(497.8) },
  /** "Course of study ____   Speciality ____" — course of study stays blank. */
  speciality: { page: 0, x: 334, y: fromTop(513.2) },
  /** "Phone number____Email:____" — one text run in the source. */
  phone: { page: 0, x: 124, y: fromTop(542.6) },
  email: { page: 0, x: 312, y: fromTop(542.6) },
} as const;

/**
 * The seal, over the "Company representative ________________" rule on the
 * last page. Centred on that rule, which runs x=470.0..556.3.
 */
const SEAL_SLOT = { page: 4, centreX: 513, baselineY: fromTop(608), width: 58 } as const;

/** The size the source sets its form values in. Matched, not chosen. */
const FIELD_SIZE = 9.5;

/**
 * The source is Latin-1 text set in a browser; a student's name may not be.
 * WinAnsi cannot encode e.g. Cyrillic or Arabic, and `drawText` throws on it,
 * which would take the whole download away over one character. Unencodable
 * characters are dropped rather than allowed to fail the document — and the
 * blank they leave is the same ruled blank the paper form has.
 */
const toWinAnsi = (value: string) =>
  value
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/[^\x20-\xFF]/g, '');

function stamp(page: PDFPage, font: PDFFont, at: { x: number; y: number }, value: string) {
  const text = toWinAnsi(value).trim();
  if (!text) return;
  page.drawText(text, {
    x: at.x,
    y: at.y,
    size: FIELD_SIZE,
    font,
    color: rgb(0, 0, 0),
  });
}

/**
 * Produces the enrolment contract for one case: the client's document with
 * this student's details written into its blanks.
 *
 * COURSE OF STUDY IS DELIBERATELY LEFT BLANK. Nothing in the schema means it
 * — `programs.degree` is free text, `education_background` is
 * first_year/transfer — so it is completed by hand, exactly as on paper.
 *
 * THE SEAL is applied only when `fields.ycgSigned` is true AND the asset
 * reads. The gate is answered from `contract_ycg_signed_at` by the route; a
 * stamp on an unexecuted contract is a forgery of the company's own
 * instrument.
 */
export async function buildContractPdf(fields: ContractFields): Promise<Buffer> {
  const doc = await PDFDocument.load(await readFile(SOURCE));
  const pages = doc.getPages();

  /**
   * Helvetica, not an embedded copy of the source's own face.
   *
   * The source embeds subsets of its fonts — only the glyphs it actually uses
   * — so reusing one would fail on the first character of a student's name it
   * does not contain. Helvetica is metrically close to the source's sans and
   * always encodes what a Latin-script name needs.
   */
  const font = await doc.embedFont(StandardFonts.Helvetica);

  const page1 = pages[FIELDS.agreementNumber.page];
  if (!page1) throw new Error('[contract/pdf] the source document has no first page');

  stamp(page1, font, FIELDS.agreementNumber, fields.agreementNumber);
  if (fields.day) stamp(page1, font, FIELDS.day, fields.day);
  if (fields.month) stamp(page1, font, FIELDS.month, fields.month);
  stamp(page1, font, FIELDS.fullName, fields.fullName);
  if (fields.nationality) stamp(page1, font, FIELDS.nationality, fields.nationality);
  if (fields.passportNumber) stamp(page1, font, FIELDS.passportNumber, fields.passportNumber);
  if (fields.speciality) stamp(page1, font, FIELDS.speciality, fields.speciality);
  if (fields.phone) stamp(page1, font, FIELDS.phone, fields.phone);
  stamp(page1, font, FIELDS.email, fields.email);

  // ---- the seal ------------------------------------------------------------
  const seal = fields.ycgSigned ? await readSeal() : null;
  const sealPage = pages[SEAL_SLOT.page];
  if (seal && sealPage) {
    const image = await doc.embedPng(seal);
    const height = (SEAL_SLOT.width * SEAL_PIXELS.height) / SEAL_PIXELS.width;
    sealPage.drawImage(image, {
      x: SEAL_SLOT.centreX - SEAL_SLOT.width / 2,
      y: SEAL_SLOT.baselineY,
      width: SEAL_SLOT.width,
      height,
    });
  }

  return Buffer.from(await doc.save());
}

/** `Fatou-Camara-YCG-2026-000910-contract.pdf` — safe on every filesystem. */
export function contractFileName(studentName: string, reference: string, extension: string) {
  const slug = studentName
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${slug || 'student'}-${reference}-contract.${extension}`;
}
