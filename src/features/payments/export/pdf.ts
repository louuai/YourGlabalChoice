import 'server-only';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { readSeal, SEAL_PIXELS } from '@/features/letters/export/seal';
import {
  currencySymbol,
  currencyWord,
  receiptFigures,
  type Receipt,
} from '../receipt';
import type { PaymentMethodName } from '../methods';

/**
 * THE RECEIPT — YCG'S OWN SLIP, WITH THE BLANKS FILLED
 * ====================================================
 *
 * This fills `public/media/receipt-your-choice.png`, which IS the office's
 * receipt book: the blue "Your Choice" mark, the navy company line, the
 * address block, the vertical RECEIPT, the rounded frame, the three-row
 * account table, the four method boxes and "Thank You!" are all theirs. The
 * exporter writes into the ruled blanks and draws nothing else.
 *
 * THIS REPLACES A REBUILD, AND THE REBUILD WAS THE WRONG CALL
 *
 * The previous exporter laid the same wording out again in Word: correct
 * figures, wrong document. It had no logo, no frame, no vertical RECEIPT and
 * none of the colour — a student receiving both would not have believed they
 * came from the same company. The contract had the same fault and was fixed
 * the same way; see `features/contracts/export/pdf.ts`.
 *
 * WHERE THE TEMPLATE CAME FROM, AND WHAT WAS DONE TO IT
 *
 * The office supplied a phone scan of the pad rather than the printer's
 * artwork. It was deskewed (0.19°), cropped to the printed frame, and its
 * paper flattened to an even white. Three repairs were needed where the next
 * page of the pad had curled over the corner in the photograph:
 *
 *   · the right frame rule, redrawn from the rule above and below the fold;
 *   · the "BY" rule, extended to x=2287 — the SAME right margin the RECEIVED
 *     FROM, DOLLARS and FOR rules already end at, measured, not chosen;
 *   · the "n" of "Thank" and the "o" of "You", re-set in Liberation Sans Bold
 *     at the size fitted to the seven glyphs the fold left untouched.
 *
 * Nothing else was altered, and no element was invented: every other mark on
 * the page is the photograph's own pixels. If the office ever finds the
 * original artwork, replacing the PNG is the whole migration — the geometry
 * below is measured in template pixels, so it travels with the image.
 *
 * HOW THE POSITIONS WERE OBTAINED
 *
 * By measuring the template: the rules, the money box, the table cells and the
 * method boxes were located by scanning the image for its dark runs, not by
 * eye. `tests/receipt.ts` re-asserts the template's dimensions, so a replaced
 * image that does not match fails loudly instead of printing a student's name
 * across the frame.
 */

/** The template. Its design is the design; nothing here redraws it. */
const SOURCE = path.join(process.cwd(), 'public', 'media', 'receipt-your-choice.png');

/** The pixel geometry every constant below is measured against. */
export const TEMPLATE = { width: 2392, height: 1215 } as const;

/**
 * 8.5in wide, which is what the pad is. The page IS the receipt — there is no
 * A4 sheet with a slip floating on it, because the office hands over a slip.
 */
const PAGE_WIDTH = 612;
const K = PAGE_WIDTH / TEMPLATE.width;
const PAGE_HEIGHT = TEMPLATE.height * K;

/** Template pixels -> PDF points, measured from the bottom as pdf-lib does. */
const px = (v: number) => v * K;
const fromTop = (y: number) => PAGE_HEIGHT - y * K;

/**
 * Every blank on the form, in template pixels.
 *
 * `x` is where the writing starts (or ends, for the right-aligned figures) and
 * `y` is the baseline — a little above the rule, where a pen would sit.
 */
const FIELDS = {
  /** Top right, above the DATE rule: the only mark not on a pre-printed blank. */
  number: { x: 2287, y: 250, size: 28, align: 'right' as const },
  /** "DATE ______________" */
  date: { x: 1720, y: 296, size: 40, align: 'left' as const },
  /** "RECEIVED FROM ______________" */
  receivedFrom: { x: 530, y: 479, size: 40, align: 'left' as const },
  /** "______________ DOLLARS" */
  amountInWords: { x: 170, y: 613, size: 38, align: 'left' as const },
  /** "FOR ______________" */
  purpose: { x: 280, y: 748, size: 40, align: 'left' as const },
  /** "BY ______________" */
  by: { x: 1330, y: 1046, size: 40, align: 'left' as const },
} as const;

/** The boxed figure beside the pre-printed "$", split by its cents rule. */
const MONEY_BOX = { dollarsRight: 2165, centsLeft: 2196, baseline: 472, size: 44 } as const;

/** The three-row account table: one baseline per row, one column per part. */
const TABLE = {
  dollarsRight: 748,
  centsLeft: 775,
  size: 34,
  rows: { amountOfAccount: 955, thisPayment: 1032, balanceDue: 1108 },
} as const;

/**
 * The four method boxes, top-left corner and side, in template pixels.
 *
 * Keyed by `PaymentMethodName`, in the order the pad prints them, so a new
 * method added to `payments/methods.ts` fails to compile here rather than
 * silently ticking nothing.
 */
const METHOD_BOX = {
  x: 883,
  side: 53,
  y: {
    cash: 907,
    check: 967,
    credit_card: 1023,
    money_order: 1081,
  } satisfies Record<PaymentMethodName, number>,
} as const;

/**
 * The pre-printed currency marks, for the day a payment is not in dollars.
 *
 * The pad says "$" and "DOLLARS" because YCG invoices in dollars. It is not a
 * law: `programs.tuition_currency` exists, and a euro payment printed on a
 * slip that says DOLLARS is a misstatement of what was paid. When — and only
 * when — the currency is not USD, these two are covered and re-set. In the
 * ordinary case nothing is drawn here and the template is untouched.
 */
const PREPRINTED = {
  symbol: { x: 1838, y: 450, w: 40, h: 48 },
  word: { x: 2106, y: 598, w: 182, h: 35 },
} as const;

/** The stamp, in the clear area between the method boxes and the BY rule. */
const SEAL_SLOT = { centreX: 1980, centreY: 918, width: 200 } as const;

const PAPER = rgb(253 / 255, 253 / 255, 252 / 255);
const INK = rgb(0.08, 0.09, 0.11);

/**
 * The template is a Latin-1 form; a student's name may not be. WinAnsi cannot
 * encode Cyrillic or Arabic and `drawText` throws on it, which would take the
 * whole receipt away over one character. Unencodable characters are dropped
 * rather than allowed to fail the document — the same rule the contract uses.
 */
const toWinAnsi = (value: string) =>
  value
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    // The en dash, em dash and euro sign ARE in WinAnsi (0x96/0x97/0x80) and
    // the slip uses them — "Tuition — General Surgery", and "€" whenever a
    // payment was not in dollars — so they are kept rather than dropped.
    .replace(/[^\x20-\xFF\u2013\u2014\u20AC]/g, '');

function write(
  page: PDFPage,
  font: PDFFont,
  at: { x: number; y: number; size: number; align?: 'left' | 'right' },
  value: string,
) {
  const text = toWinAnsi(value).trim();
  if (!text) return;
  const size = px(at.size);
  const width = font.widthOfTextAtSize(text, size);
  page.drawText(text, {
    x: at.align === 'right' ? px(at.x) - width : px(at.x),
    y: fromTop(at.y),
    size,
    font,
    color: INK,
  });
}

/** `1,234` and `56` — the two halves the boxed figure is ruled for. */
function splitFigure(value: number, currency: string): [string, string] {
  const figure = receiptFigures(value, currency);
  const [whole = '0', cents = '00'] = figure.split('.');
  return [whole, cents];
}

/**
 * Produces the receipt for ONE payment: YCG's own slip with this payment's
 * details written into it.
 *
 * THE THREE TABLE FIGURES ARE THE PAYMENT'S FROZEN SNAPSHOT, not a live sum —
 * `buildReceipt` takes them from the payment row precisely so that an August
 * slip still says what it said in August. Nothing is recomputed here.
 *
 * THE SEAL is always drawn. Unlike the contract, a receipt is issued only when
 * money has actually been received and recorded by an admin, so there is no
 * unexecuted state to guard against: the slip exists because the payment does.
 */
export async function buildReceiptPdf(receipt: Receipt): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);

  const template = await doc.embedPng(await readFile(SOURCE));
  page.drawImage(template, { x: 0, y: 0, width: PAGE_WIDTH, height: PAGE_HEIGHT });

  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  // ---- the ruled blanks ----------------------------------------------------
  write(page, bold, FIELDS.number, `No. ${receipt.number}`);
  write(page, font, FIELDS.date, formatReceiptDate(receipt.date));
  write(page, font, FIELDS.receivedFrom, receipt.receivedFrom);
  write(page, font, FIELDS.amountInWords, receipt.amountInWords);
  write(page, font, FIELDS.purpose, receipt.purpose);
  write(
    page,
    font,
    FIELDS.by,
    // The reference is what the office writes on the BY line when the payment
    // arrived by cheque or transfer; the operator's name when it did not.
    receipt.by ?? receipt.reference ?? '',
  );

  // ---- the boxed figure ----------------------------------------------------
  const [whole, cents] = splitFigure(receipt.amount, receipt.currency);
  write(
    page,
    bold,
    { x: MONEY_BOX.dollarsRight, y: MONEY_BOX.baseline, size: MONEY_BOX.size, align: 'right' },
    whole,
  );
  write(
    page,
    bold,
    { x: MONEY_BOX.centsLeft, y: MONEY_BOX.baseline, size: MONEY_BOX.size },
    cents,
  );

  // ---- the account table ---------------------------------------------------
  const rows: [number, number][] = [
    [receipt.amountOfAccount, TABLE.rows.amountOfAccount],
    [receipt.thisPayment, TABLE.rows.thisPayment],
    [receipt.balanceDue, TABLE.rows.balanceDue],
  ];
  for (const [value, baseline] of rows) {
    const [w, c] = splitFigure(value, receipt.currency);
    write(page, font, { x: TABLE.dollarsRight, y: baseline, size: TABLE.size, align: 'right' }, w);
    write(page, font, { x: TABLE.centsLeft, y: baseline, size: TABLE.size }, c);
  }

  // ---- exactly one method box ---------------------------------------------
  tickMethod(page, font, receipt.method);

  // ---- a currency that is not the pre-printed one --------------------------
  if (receipt.currency.toUpperCase() !== 'USD') {
    restate(page, bold, PREPRINTED.symbol, currencySymbol(receipt.currency), 40);
    restate(page, bold, PREPRINTED.word, currencyWord(receipt.currency), 30);
  }

  // ---- the seal ------------------------------------------------------------
  const seal = await readSeal();
  if (seal) {
    const image = await doc.embedPng(seal);
    const width = px(SEAL_SLOT.width);
    const height = (width * SEAL_PIXELS.height) / SEAL_PIXELS.width;
    page.drawImage(image, {
      x: px(SEAL_SLOT.centreX) - width / 2,
      y: fromTop(SEAL_SLOT.centreY) - height / 2,
      width,
      height,
    });
  }

  return Buffer.from(await doc.save());
}

/**
 * Marks the box for the method the payment was recorded under, and no other.
 *
 * A cross drawn inside the pre-printed square, which is what the office does
 * with a pen. The three other squares are left exactly as printed — a receipt
 * that ticked two of them would be describing a payment nobody made.
 */
function tickMethod(page: PDFPage, font: PDFFont, method: Receipt['method']) {
  const top = METHOD_BOX.y[method];
  const size = px(METHOD_BOX.side * 0.78);
  const text = 'X';
  const width = font.widthOfTextAtSize(text, size);
  page.drawText(text, {
    x: px(METHOD_BOX.x + METHOD_BOX.side / 2) - width / 2,
    y: fromTop(top + METHOD_BOX.side * 0.82),
    size,
    font,
    color: INK,
  });
}

/** Covers a pre-printed mark and writes the right one in its place. */
function restate(
  page: PDFPage,
  font: PDFFont,
  slot: { x: number; y: number; w: number; h: number },
  value: string,
  size: number,
) {
  page.drawRectangle({
    x: px(slot.x - 4),
    y: fromTop(slot.y + slot.h + 4),
    width: px(slot.w + 8),
    height: px(slot.h + 8),
    color: PAPER,
  });
  const text = toWinAnsi(value);
  const fontSize = px(size);
  page.drawText(text, {
    x: px(slot.x + slot.w) - font.widthOfTextAtSize(text, fontSize),
    y: fromTop(slot.y + slot.h),
    size: fontSize,
    font,
    color: INK,
  });
}

/**
 * `21 Aug 2026` — the form's date blank, in English like the rest of the slip.
 *
 * Not localised, deliberately: `receipt.ts` explains why a financial document
 * does not change wording with the reader's interface language.
 */
export function formatReceiptDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}
