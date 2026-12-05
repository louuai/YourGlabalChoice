import { getTranslations } from 'next-intl/server';
import { CheckCircle2, CircleAlert, FileDown, FileText, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { formatDate, formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { CasePaymentDetail } from '@/lib/data/types';
import type { Locale } from '@/i18n/routing';
import { PaymentLedgerActions } from './payment-ledger-actions';
import { PaymentStatusBadge } from './payment-status-badge';

/**
 * PAYMENTS, ON THE CASE PAGE
 * ==========================
 *
 * A LEDGER, NOT A LIFECYCLE STEP. This panel sits beside the contract and the
 * travel sections, but unlike them it gates nothing and is gated by nothing. A
 * case runs admission -> contract -> travel whatever the balance says, and an
 * admin may record money at any point along it — which is what the business
 * actually does, because students pay in instalments while their file
 * progresses.
 *
 * This replaces the panel for a single all-or-nothing payment that used to
 * open travel. What survived of that version is the receipt, which was already
 * shaped for instalments.
 *
 * THE FOUR STATES
 *
 *   notConfigured — no total agreed. One control: set it up.
 *   unpaid        — agreed, nothing arrived. The figures and the control.
 *   partial       — all four figures, the history, and the control.
 *   paid          — the history and a settled notice, and NO payment control,
 *                   because there is nothing left to record. Offering one that
 *                   the repository would refuse is worse than offering none.
 *
 * WHAT IT NEVER RENDERS: a storage path, a raw id, or a cumulative receipt.
 * Each payment links to ITS OWN slip — a student who paid 500 today gets a
 * receipt for 500.
 *
 * RTL: logical utilities only (`ms-auto`). No `ml-`, `mr-`, `pl-`, `pr-`,
 * `left-`, `right-`, `text-left` or `text-right` in this file.
 */

export type CasePaymentView = {
  applicationId: string | null;
  detail: CasePaymentDetail | null;
  /** Today as YYYY-MM-DD, resolved server-side for the date field's default. */
  today: string;
};

/** How many payments the panel shows before deferring to the dashboard. */
const LATEST = 4;

export async function CasePaymentPanel({
  view,
  locale,
}: {
  view: CasePaymentView;
  locale: Locale;
}) {
  const t = await getTranslations('crm');

  if (!view.applicationId || !view.detail) {
    return (
      <p className="max-w-prose text-xs leading-relaxed text-muted-foreground">
        {t('payment.noApplication')}
      </p>
    );
  }

  const { summary, account, payments, suggested } = view.detail;
  const money = (value: number) => formatMoney(value, summary.currency, locale);

  /* ---- no total agreed --------------------------------------------------
     Nothing to show but the reason and the way out of it.                  */
  if (!account) {
    return (
      <div className="flex flex-col gap-4">
        <p className="flex items-start gap-2 text-sm font-medium">
          <Wallet aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          {t('payment.notConfiguredTitle')}
        </p>
        <p className="max-w-prose text-xs leading-relaxed text-muted-foreground">
          {t('payment.notConfiguredBody')}
        </p>
        <div className="self-start">
          <PaymentLedgerActions
            applicationId={view.applicationId}
            mode="setUp"
            suggestedTotal={suggested.totalDue}
            suggestedCurrency={suggested.currency}
            today={view.today}
            variant="primary"
          />
        </div>
      </div>
    );
  }

  const settled = summary.status === 'paid';

  return (
    <div className="flex flex-col gap-5">
      {/* ---- status and the correction control --------------------------- */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PaymentStatusBadge status={summary.status} size="md" />
        <PaymentLedgerActions
          applicationId={view.applicationId}
          mode="edit"
          currency={account.currency}
          remaining={summary.remaining}
          suggestedTotal={account.totalDue}
          today={view.today}
        />
      </div>

      {/* ---- the three figures ------------------------------------------- */}
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
        <Figure label={t('payment.totalDue')} value={money(account.totalDue)} />
        <Figure label={t('payment.totalPaid')} value={money(summary.totalPaid)} />
        <Figure
          label={t('payment.remaining')}
          value={money(summary.remaining ?? 0)}
          emphasis={!settled}
        />
      </dl>

      {settled ? (
        <p className="flex items-start gap-2 rounded-xl border border-success/35 bg-success/8 p-3 text-xs leading-relaxed">
          <CheckCircle2 aria-hidden className="mt-0.5 size-3.5 shrink-0 text-success" />
          {t('payment.settledNotice')}
        </p>
      ) : (
        <div className="border-t border-border pt-4">
          <PaymentLedgerActions
            applicationId={view.applicationId}
            mode="record"
            currency={account.currency}
            remaining={summary.remaining}
            remainingLabel={money(summary.remaining ?? 0)}
            today={view.today}
            variant="primary"
          />
        </div>
      )}

      {/* ---- the history -------------------------------------------------- */}
      {payments.length > 0 ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
              {t('payment.history')}
            </p>
            <span className="text-2xs text-muted-foreground">
              {t('payment.countPayments', { count: summary.paymentCount })}
            </span>
          </div>

          <ul className="flex flex-col divide-y divide-border">
            {payments.slice(0, LATEST).map((payment) => (
              <li key={payment.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                <span className="font-mono text-2xs tabular-nums text-muted-foreground">
                  {payment.receiptNumber}
                </span>
                <span className="text-sm font-medium tabular-nums">
                  {formatMoney(payment.amount, payment.currency, locale)}
                </span>
                <span className="text-2xs text-muted-foreground">
                  {formatDate(payment.paidOn, locale)} · {t(`payment.methods.${payment.method}`)}
                </span>
                {/*
                  The receipt for THIS payment. Never a cumulative one.

                  ONE DOCUMENT, ONE SOURCE. Both controls hit the same route,
                  which fills YCG's own receipt slip — the design is theirs.
                  `?download=1` only changes the Content-Disposition.
                */}
                <span className="ms-auto flex shrink-0 items-center gap-1">
                  <Button asChild size="sm" variant="ghost">
                    <a
                      href={`/api/payments/${payment.id}/receipt/pdf`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <FileText aria-hidden />
                      <span className="sr-only">
                        {t('payment.openReceiptFor', { number: payment.receiptNumber })}
                      </span>
                    </a>
                  </Button>
                  <Button asChild size="sm" variant="ghost">
                    <a href={`/api/payments/${payment.id}/receipt/pdf?download=1`}>
                      <FileDown aria-hidden />
                      <span className="sr-only">
                        {t('payment.downloadReceiptFor', { number: payment.receiptNumber })}
                      </span>
                    </a>
                  </Button>
                </span>
              </li>
            ))}
          </ul>

          {summary.paymentCount > LATEST && (
            <Button asChild size="sm" variant="ghost" className="self-start">
              <Link href={`${routes.admin.payments}?q=${encodeURIComponent(summary.applicationId)}`}>
                {t('payment.viewAll')}
              </Link>
            </Button>
          )}
        </div>
      ) : (
        <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
          <CircleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          {t('payment.noPaymentsYet')}
        </p>
      )}
    </div>
  );
}

function Figure({
  label,
  value,
  emphasis = false,
}: {
  label: string;
  value: string;
  emphasis?: boolean;
}) {
  return (
    <div>
      <dt className="text-2xs uppercase tracking-[0.08em] text-muted-foreground">{label}</dt>
      <dd className={cn('mt-0.5 tabular-nums', emphasis ? 'text-lg font-semibold' : 'text-base')}>
        {value}
      </dd>
    </div>
  );
}
