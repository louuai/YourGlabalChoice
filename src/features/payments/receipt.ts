import type { PaymentMethodName } from './methods';

/**
 * THE RECEIPT
 * ===========
 *
 * A faithful electronic copy of the paper receipt book YCG already writes by
 * hand. The office gives students a numbered slip from a carbon book; this
 * produces the same slip from records already in the system, so the two can sit
 * in the same folder without one looking like a different company's document.
 *
 * WHY MODEL IT HERE RATHER THAN IN THE PAGE
 *
 * Two renderers consume it — the printable page and the .docx export — and they
 * must never disagree about the amount, the words, or the receipt number. Both
 * take the same `Receipt` object, built once, from the same records. A layout
 * that computed its own total would eventually compute a different one.
 *
 * INSTALMENTS, WHICH THIS FILE ANTICIPATED
 *
 * It used to say that `AMOUNT OF ACCOUNT` and `THIS PAYMENT` carried the same
 * figure and `BALANCE DUE` was always zero, "and the day instalments arrive
 * the shape is already right". They have arrived, and it was.
 *
 * A receipt now describes ONE PAYMENT out of possibly many. If a student paid
 * 500 today against a 3,000 account with 700 already received, the slip says
 * THIS PAYMENT 500, AMOUNT OF ACCOUNT 3,000, BALANCE DUE 1,800 — never the
 * cumulative 1,200, which is not a payment anybody made.
 *
 * Those three figures come from the payment row's frozen snapshot, not from
 * summing the ledger at render time. That is what keeps an August slip saying
 * "balance due 2,500" after October's payment, and after an admin later
 * corrects the total due. See `20262001000000_payment_ledger.sql`.
 *
 * The legacy shape still resolves: a `ReceiptSource` with no `ledger` block
 * behaves exactly as before — account equals payment, balance zero — so
 * receipts issued under the old all-or-nothing scheme keep printing correctly.
 *
 * ENGLISH ONLY, ON PURPOSE. The paper book is English, the amount is written in
 * English words, and a receipt is a financial document whose wording should not
 * change with the reader's interface language. The surrounding UI is
 * translated; the slip is not.
 */

export type Receipt = {
  /** Human-facing number. The application reference, which is already unique. */
  number: string;
  /** ISO date the payment was recorded. */
  date: string;
  receivedFrom: string;
  amount: number;
  currency: string;
  /** The amount written out, as the paper form requires. */
  amountInWords: string;
  /** What the payment is for — the program the student applied to. */
  purpose: string;
  amountOfAccount: number;
  thisPayment: number;
  balanceDue: number;
  method: PaymentMethodName;
  /** Cheque number or transfer id, when the operator recorded one. */
  reference: string | null;
  /** Who took the money, for the "BY" line. */
  by: string | null;
};

export const RECEIPT_ISSUER = {
  name: 'YOUR CHOICE GLOBAL COMPANY',
  addressLines: ['Bukhara, Uzbekistan'],
  email: 'yourchoiceuzb@gmail.com',
} as const;

/* -------------------------------------------------------------------------- */
/*  Amount in words                                                           */
/* -------------------------------------------------------------------------- */

const ONES = [
  '', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
  'seventeen', 'eighteen', 'nineteen',
];
const TENS = [
  '', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety',
];
/** Enough for any tuition figure; beyond a trillion the caller has other problems. */
const SCALES = ['', ' thousand', ' million', ' billion'];

function underThousand(value: number): string {
  if (value < 20) return ONES[value]!;
  if (value < 100) {
    const rest = value % 10;
    return TENS[Math.floor(value / 10)]! + (rest ? `-${ONES[rest]}` : '');
  }
  const rest = value % 100;
  return `${ONES[Math.floor(value / 100)]} hundred${rest ? ` ${underThousand(rest)}` : ''}`;
}

/**
 * "3500" -> "three thousand five hundred".
 *
 * WHY WRITE THIS RATHER THAN INSTALL IT. Two dozen lines, no locale handling
 * wanted (the slip is English by design), and a dependency here would be a
 * dependency inside the one code path that prints money.
 *
 * Cents are handled the way the paper form does: the words cover the whole
 * units and the fraction is written as "and NN/100", which is what a cashier
 * writes on a cheque.
 */
export function amountInWords(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '';

  const whole = Math.floor(value);
  const cents = Math.round((value - whole) * 100);

  let words = '';
  if (whole === 0) {
    words = 'zero';
  } else {
    let remaining = whole;
    const groups: string[] = [];
    let scale = 0;
    while (remaining > 0 && scale < SCALES.length) {
      const group = remaining % 1000;
      if (group > 0) groups.unshift(underThousand(group) + SCALES[scale]);
      remaining = Math.floor(remaining / 1000);
      scale += 1;
    }
    words = groups.join(' ');
  }

  if (cents > 0) words += ` and ${String(cents).padStart(2, '0')}/100`;
  return words;
}

/** Sentence case, as the form is written by hand: first letter only. */
export function amountInWordsForForm(value: number): string {
  const words = amountInWords(value);
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : '';
}

/* -------------------------------------------------------------------------- */
/*  Building one                                                              */
/* -------------------------------------------------------------------------- */

export type ReceiptSource = {
  applicationReference: string;
  studentName: string;
  programTitle: string | null;
  paymentReceivedAt: string;
  paymentAmount: number;
  paymentCurrency: string;
  paymentMethod: PaymentMethodName;
  paymentReference: string | null;
  recordedByName: string | null;
  /**
   * The ledger's frozen snapshot for THIS payment. Absent for a receipt
   * resolved through the superseded single-payment route, which is why it is
   * optional rather than required — the old slips must keep resolving.
   */
  ledger?: {
    /** 1-based position in the case's history. Makes the receipt number. */
    sequence: number;
    totalDueAtPayment: number;
    balanceAfter: number;
  };
};

/**
 * Every field comes from a stored record. Nothing is recomputed from a live
 * program price — the application froze the amount when the payment was
 * recorded, precisely so that a later price change cannot alter a receipt a
 * student is already holding.
 */
export function buildReceipt(source: ReceiptSource): Receipt {
  const amount = source.paymentAmount;
  const ledger = source.ledger;

  return {
    // `YCG-2026-000012/02` for a ledger payment; the bare reference for a
    // legacy one, where there was only ever a single receipt per case.
    number: ledger
      ? `${source.applicationReference}/${String(ledger.sequence).padStart(2, '0')}`
      : source.applicationReference,
    date: source.paymentReceivedAt,
    receivedFrom: source.studentName,
    amount,
    currency: source.paymentCurrency,
    amountInWords: amountInWordsForForm(amount),
    purpose: source.programTitle
      ? `Tuition — ${source.programTitle}`
      : 'Tuition',
    // THE THREE FIGURES OF THE PAPER FORM. `thisPayment` is always this
    // payment — never a running total — and the other two are the account as
    // it stood when this payment was recorded.
    amountOfAccount: ledger ? ledger.totalDueAtPayment : amount,
    thisPayment: amount,
    balanceDue: ledger ? ledger.balanceAfter : 0,
    method: source.paymentMethod,
    reference: source.paymentReference,
    by: source.recordedByName,
  };
}

/**
 * `3,500.00` — the figures column of the form, always in English grouping and
 * WITHOUT a currency symbol.
 *
 * The symbol is preprinted on the paper form beside the box, not written into
 * it, so it belongs to the layout rather than to the number. Keeping them apart
 * also stops "$ $3,500.00" appearing wherever a template already prints one.
 */
export function receiptFigures(value: number, _currency?: string): string {
  void _currency;
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/**
 * The symbol that sits in front of the boxes — `$` for USD, and the ISO code
 * for a currency with no symbol.
 *
 * NOT HARD-CODED TO `$`. The receipt is built from `programs.tuition_currency`,
 * and the day a program is priced in soms or euros a dollar sign on the slip
 * would be a misstatement of what was paid.
 */
export function currencySymbol(currency: string): string {
  const parts = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
  }).formatToParts(1);
  return parts.find((part) => part.type === 'currency')?.value ?? currency;
}

/**
 * `DOLLARS` — the word on the line where the amount is spelled out.
 *
 * Named explicitly for the currencies YCG actually invoices in, because `Intl`
 * returns "US Dollar" and "Uzbekistani Som", and the paper form the office
 * writes by hand says DOLLARS. Anything else falls back to the display name,
 * pluralised — wordy, but correct, and it never prints the wrong currency.
 */
const CURRENCY_WORD: Record<string, string> = {
  USD: 'DOLLARS',
  EUR: 'EUROS',
  UZS: 'SOMS',
  GBP: 'POUNDS',
  RUB: 'RUBLES',
};

export function currencyWord(currency: string): string {
  const known = CURRENCY_WORD[currency.toUpperCase()];
  if (known) return known;
  const name = new Intl.DisplayNames(['en'], { type: 'currency' }).of(currency) ?? currency;
  return `${name}S`.toUpperCase().replace(/SS$/, 'S');
}

/** `receipt-YCG-2026-000004.docx` — safe on every filesystem. */
export function receiptFileName(reference: string, extension: string) {
  const slug = reference.replace(/[^A-Za-z0-9-]+/g, '-').replace(/^-|-$/g, '');
  return `receipt-${slug || 'ycg'}.${extension}`;
}
