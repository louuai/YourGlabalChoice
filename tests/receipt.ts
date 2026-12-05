/**
 * RECEIPT
 * =======
 *
 * The one document in the product that states a sum of money. It is handed to
 * a student and kept beside the carbon copy in the office, so the things worth
 * proving are arithmetic and provenance, not layout:
 *
 *   1. The amount in words matches the amount in figures, including cents and
 *      the awkward boundaries (nineteen/twenty, ninety-nine/one hundred, the
 *      thousand rollovers) where hand-written English goes wrong.
 *   2. Every field comes from a stored record. The receipt never recomputes a
 *      price from the live program — a tuition rise must not alter a slip a
 *      student is already holding.
 *   3. The PDF is a real PDF, laid on YCG's OWN receipt slip, carrying the
 *      figures, the words and exactly one ticked method box — in the box that
 *      matches the method, which is checked by coordinate, not by eye.
 *   4. The currency is whatever was charged. `$` and DOLLARS are pre-printed on
 *      the pad, so a payment in another currency covers and restates them.
 *
 * Run:  npx tsx tests/receipt.ts
 */
import { inflateSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import {
  amountInWords,
  amountInWordsForForm,
  buildReceipt,
  currencySymbol,
  currencyWord,
  receiptFigures,
  receiptFileName,
} from '@/features/payments/receipt';
import { buildReceiptPdf, TEMPLATE } from '@/features/payments/export/pdf';
import { PAYMENT_METHODS } from '@/features/payments/methods';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  if (JSON.stringify(got) === JSON.stringify(want)) {
    pass += 1;
    console.log(`  PASS  ${name}`);
  } else {
    fail += 1;
    console.log(
      `  FAIL  ${name}\n        got  ${JSON.stringify(got)}\n        want ${JSON.stringify(want)}`,
    );
  }
}

/* -------------------------------------------------------------------------- */

console.log('\nAmount in words');

const WORDS: Array<[number, string]> = [
  [0, 'zero'],
  [1, 'one'],
  [7, 'seven'],
  [10, 'ten'],
  // The two places English stops being regular.
  [13, 'thirteen'],
  [19, 'nineteen'],
  [20, 'twenty'],
  [21, 'twenty-one'],
  [99, 'ninety-nine'],
  [100, 'one hundred'],
  [101, 'one hundred one'],
  [115, 'one hundred fifteen'],
  [999, 'nine hundred ninety-nine'],
  [1000, 'one thousand'],
  [1001, 'one thousand one'],
  [3500, 'three thousand five hundred'],
  [10_000, 'ten thousand'],
  [100_000, 'one hundred thousand'],
  [999_999, 'nine hundred ninety-nine thousand nine hundred ninety-nine'],
  [1_000_000, 'one million'],
  [2_500_000, 'two million five hundred thousand'],
];
for (const [value, want] of WORDS) check(`${value}`, amountInWords(value), want);

console.log('\nCents are written as the form writes them');
check('half a unit', amountInWords(1250.5), 'one thousand two hundred fifty and 50/100');
check('quarter', amountInWords(4200.25), 'four thousand two hundred and 25/100');
check('one cent pads to two digits', amountInWords(10.01), 'ten and 01/100');
// Floating point: 0.1 + 0.2 arithmetic must not leak "and 30/100" as 29 or 31.
check('rounding is on the cent', amountInWords(0.1 + 0.2), 'zero and 30/100');
check('a negative amount yields nothing rather than nonsense', amountInWords(-5), '');
check('NaN yields nothing', amountInWords(Number.NaN), '');

console.log('\nSentence case for the form line');
check('capitalised', amountInWordsForForm(3500), 'Three thousand five hundred');
check('empty stays empty', amountInWordsForForm(-1), '');

/* -------------------------------------------------------------------------- */

console.log('\nFigures and currency');
check('grouped to two decimals', receiptFigures(3500), '3,500.00');
check('no currency symbol in the box', receiptFigures(3500, 'USD').includes('$'), false);
check('zero prints in full', receiptFigures(0), '0.00');
check('dollars', [currencySymbol('USD'), currencyWord('USD')], ['$', 'DOLLARS']);
check('euros', [currencySymbol('EUR'), currencyWord('EUR')], ['€', 'EUROS']);
check('soms', [currencySymbol('UZS'), currencyWord('UZS')], ['UZS', 'SOMS']);
// The point of the whole helper: a program priced elsewhere must not print
// a dollar sign.
check('an unknown code never falls back to $', currencySymbol('XAF') === '$', false);

/* -------------------------------------------------------------------------- */

console.log('\nBuilding a receipt from stored records');

const SOURCE = {
  applicationReference: 'YCG-2026-000004',
  studentName: 'Amina Haddad',
  programTitle: 'General Medicine (MD)',
  paymentReceivedAt: '2026-08-18T10:00:00.000Z',
  paymentAmount: 3500,
  paymentCurrency: 'USD',
  paymentMethod: 'check' as const,
  paymentReference: 'CHQ-4471',
  recordedByName: null,
};

const receipt = buildReceipt(SOURCE);

check('the number is the application reference', receipt.number, 'YCG-2026-000004');
check('the payer is the student', receipt.receivedFrom, 'Amina Haddad');
check('the amount is the one that was paid', receipt.amount, 3500);
check('the currency is the one that was paid', receipt.currency, 'USD');
check('the words agree with the figures', receipt.amountInWords, 'Three thousand five hundred');
check('the purpose names the program', receipt.purpose, 'Tuition — General Medicine (MD)');
check('the method is carried through', receipt.method, 'check');
check('the operator reference is carried through', receipt.reference, 'CHQ-4471');

console.log('\nOne payment, in full');
check('the account line equals the payment', receipt.amountOfAccount, receipt.thisPayment);
check('nothing is left owing', receipt.balanceDue, 0);

console.log('\nMissing optional facts degrade, they do not invent');
const noProgram = buildReceipt({ ...SOURCE, programTitle: null, paymentReference: null });
check('a receipt with no program still says what it is for', noProgram.purpose, 'Tuition');
check('no reference means no reference', noProgram.reference, null);
check('the BY line is left for a signature', noProgram.by, null);

console.log('\nFile name');
check('slugged', receiptFileName('YCG-2026-000004', 'pdf'), 'receipt-YCG-2026-000004.pdf');
check(
  'a reference with punctuation cannot escape the name',
  receiptFileName('../../etc/passwd', 'pdf'),
  'receipt-etc-passwd.pdf',
);

/* -------------------------------------------------------------------------- */

console.log("\nThe PDF is YCG's own slip");

/**
 * The page's content stream, inflated.
 *
 * pdf-lib writes one uncompressed-then-Flate content stream per page and the
 * images as their own streams. The content stream is the one containing `BT`,
 * which no image ever does. Parsed by hand for the same reason the .docx suite
 * parsed the ZIP by hand: a test that trusted a library to read what that same
 * library wrote would prove nothing.
 */
function contentStream(buffer: Buffer): string {
  let best = '';
  let bestRuns = -1;
  let i = 0;
  while (true) {
    const open = buffer.indexOf('stream', i);
    if (open < 0) break;
    let start = open + 6;
    if (buffer[start] === 0x0d) start += 1;
    if (buffer[start] === 0x0a) start += 1;
    const end = buffer.indexOf('endstream', start);
    if (end < 0) break;
    try {
      const text = inflateSync(buffer.subarray(start, end)).toString('latin1');
      // A megabyte of decoded pixels will contain the two bytes "BT" by
      // accident, so the winner is the stream with the most text runs — the
      // image data has none, because a run is `<hex> Tj`.
      const runs = (text.match(/<[0-9A-Fa-f]+>\s*Tj/g) ?? []).length;
      if (runs > bestRuns) {
        bestRuns = runs;
        best = text;
      }
    } catch {
      /* not Flate-encoded */
    }
    i = end + 9;
  }
  if (bestRuns <= 0) throw new Error('no content stream in the document');
  return best;
}

/**
 * What the slip actually SAYS, as opposed to what the pad already printed.
 *
 * pdf-lib emits every run as a hex string, so this decodes `<48656C6C6F> Tj`
 * back to text. Three WinAnsi codepoints differ from Latin-1 and all three
 * appear on this document — the euro sign and the two dashes.
 */
function drawnText(stream: string): string {
  const runs = stream.match(/<([0-9A-Fa-f]+)>\s*Tj/g) ?? [];
  return runs
    .map((run) => {
      const hex = run.slice(1, run.indexOf('>'));
      return Buffer.from(hex, 'hex')
        .toString('latin1')
        .replace(/\x80/g, '\u20AC')
        .replace(/\x96/g, '\u2013')
        .replace(/\x97/g, '\u2014');
    })
    .join('\n');
}

/** Every `Tm` position that immediately precedes a drawn run. */
function runsWithPositions(stream: string): Array<{ x: number; y: number; text: string }> {
  const out: Array<{ x: number; y: number; text: string }> = [];
  const re = /1 0 0 1 ([\d.-]+) ([\d.-]+) Tm\s*<([0-9A-Fa-f]+)>\s*Tj/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(stream)) !== null) {
    out.push({
      x: Number(m[1]),
      y: Number(m[2]),
      text: Buffer.from(m[3]!, 'hex').toString('latin1'),
    });
  }
  return out;
}

/** How many image XObjects the page draws. */
function imageCount(stream: string): number {
  return (stream.match(/\/Image-\d+ Do/g) ?? []).length;
}

async function main() {
  /* ---- the template is the client's file, at the size the geometry assumes --
     Every coordinate in `export/pdf.ts` is measured in this image's pixels. A
     replacement of a different size would silently move every field, so the
     dimensions are read out of the PNG header and asserted here.            */
  const png = readFileSync('public/media/receipt-your-choice.png');
  check('the template is a PNG', png.subarray(1, 4).toString('latin1'), 'PNG');
  check('at the width the field positions were measured against', png.readUInt32BE(16), TEMPLATE.width);
  check('and the height', png.readUInt32BE(20), TEMPLATE.height);

  const buffer = await buildReceiptPdf(receipt);

  check('it is a PDF', buffer.subarray(0, 5).toString('latin1'), '%PDF-');
  check('and it is terminated', buffer.subarray(-6).toString('latin1').trim(), '%%EOF');

  const stream = contentStream(buffer);

  /* ---- one page, the size of the pad -------------------------------------
     8.5in wide. Not A4 with a slip floating on it: the office hands over a
     slip, and the document is that slip.                                    */
  const page = stream.match(/612 0 0 ([\d.]+) 0 0 cm/);
  check('the page is the width of the pad', Boolean(page), true);
  check(
    'and keeps the template aspect ratio',
    page ? Math.abs(Number(page[1]) - (612 * TEMPLATE.height) / TEMPLATE.width) < 0.01 : null,
    true,
  );

  /* ---- the design is drawn, not redrawn ----------------------------------
     Two images: the client's slip, and the seal on top of it. Anything the
     exporter DRAWS is text — no rules, no boxes, no logo.                   */
  check('the slip and the seal are both drawn', imageCount(stream), 2);

  console.log('\nWhat the slip actually says');
  const text = drawnText(stream);
  for (const fragment of [
    'No. YCG-2026-000004',
    'Amina Haddad',
    '3,500',
    'Three thousand five hundred',
    'Tuition \u2014 General Medicine (MD)',
    '18 Aug 2026',
  ]) {
    check(`it writes "${fragment}"`, text.includes(fragment), true);
  }

  /* ---- what it must NOT redraw ------------------------------------------
     The company name, the address and "Thank You!" are ON the client's slip.
     An exporter that wrote them again would be printing them twice — and
     would be back to rebuilding the design instead of filling it.           */
  for (const printed of ['YOUR CHOICE GLOBAL COMPANY', 'yourchoiceuzb@gmail.com', 'Thank You!']) {
    check(`it does not re-draw "${printed}"`, text.includes(printed), false);
  }

  console.log('\nExactly one method box is ticked, and it is the right one');
  const crosses = runsWithPositions(stream).filter((run) => run.text === 'X');
  check('one X', crosses.length, 1);

  // The four boxes are 60px apart on the template and CHECK is the second.
  // Comparing the drawn Y against the box the method names is what catches a
  // mis-ordered map — reading the receipt and seeing a tick would not.
  const K = 612 / TEMPLATE.width;
  const expectedY = (612 * TEMPLATE.height) / TEMPLATE.width - (967 + 53 * 0.82) * K;
  check(
    'and it sits in the CHECK box',
    crosses[0] ? Math.abs(crosses[0].y - expectedY) < 0.5 : null,
    true,
  );

  // Every method, not just the one this receipt happens to use: the way this
  // breaks is a map whose keys drift out of order, and that only shows on the
  // method nobody tested.
  const BOX_TOP: Record<(typeof PAYMENT_METHODS)[number], number> = {
    cash: 907,
    check: 967,
    credit_card: 1023,
    money_order: 1081,
  };
  for (const method of PAYMENT_METHODS) {
    const marks = runsWithPositions(
      contentStream(await buildReceiptPdf(buildReceipt({ ...SOURCE, paymentMethod: method }))),
    ).filter((run) => run.text === 'X');
    const want = (612 * TEMPLATE.height) / TEMPLATE.width - (BOX_TOP[method] + 53 * 0.82) * K;
    check(`${method}: exactly one box`, marks.length, 1);
    check(
      `${method}: and it is that method's box`,
      marks[0] ? Math.abs(marks[0].y - want) < 0.5 : null,
      true,
    );
  }

  console.log('\nA non-dollar receipt says so, over the pre-printed word');
  const euro = drawnText(
    contentStream(await buildReceiptPdf(buildReceipt({ ...SOURCE, paymentCurrency: 'EUR' }))),
  );
  check('EUROS is written', euro.includes('EUROS'), true);
  check('and the \u20AC symbol', euro.includes('\u20AC'), true);
  // The dollar receipt leaves the pad exactly as printed.
  check('a dollar receipt restates nothing', text.includes('DOLLARS'), false);

  console.log(`\n  passed=${pass} failed=${fail}`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
