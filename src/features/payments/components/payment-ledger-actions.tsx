'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { CirclePlus, Pencil, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useWorkflowAction } from '@/lib/hooks/use-workflow-action';
import type { ActionResult } from '@/types';
import { PAYMENT_METHODS, type PaymentMethodName } from '../methods';
import { PAYMENT_CURRENCIES } from '../ledger';
import {
  openPaymentAccount,
  recordLedgerPayment,
  updatePaymentAccount,
} from '../server/ledger-actions';

/**
 * THE TWO FINANCIAL DIALOGS
 * =========================
 *
 * `setUp`  — agree the total. Opens the account, or corrects it.
 * `record` — append one payment.
 *
 * WHY THE AMOUNT IS TYPED HERE AND WAS NOT BEFORE
 *
 * The superseded payment control took no amount: there was one price, it came
 * from the programme, and a typed figure could only be wrong. A ledger inverts
 * that — the operator is the only party who knows 500 arrived today. So the
 * field exists, and every guard around it exists with it: the dialog blocks an
 * empty or non-positive figure, the Server Action re-parses it, the repository
 * refuses anything above the balance, and `payments_before_insert()` refuses it
 * again at the database.
 *
 * THE REMAINING BALANCE IS SHOWN BESIDE THE FIELD, not just enforced. An admin
 * typing 2,000 into a case with 1,500 left should see why it will be refused
 * before they press anything.
 *
 * A FAILED SUBMIT KEEPS THE DIALOG OPEN with the message inside it, the way
 * the letter and contract dialogs do — the usual failure is a fixable one
 * (an amount over the balance, a missing account) and closing hides the fix.
 *
 * RTL: logical utilities only. No `ml-`, `mr-`, `pl-`, `pr-`, `left-`,
 * `right-`, `text-left` or `text-right` anywhere in this file.
 */

export type LedgerDialogMode = 'setUp' | 'edit' | 'record';

const ICON = { setUp: Wallet, edit: Pencil, record: CirclePlus } as const;

export function PaymentLedgerActions({
  applicationId,
  mode,
  /** Prefilled into the set-up dialog. From the programme, when it has a price. */
  suggestedTotal,
  suggestedCurrency,
  /** The account's currency and what is still owed. Both null before set-up. */
  currency,
  remaining,
  /** Formatted server-side, so the dialog never formats money itself. */
  remainingLabel,
  /** Today, as YYYY-MM-DD, resolved on the server so the field has a default. */
  today,
  variant = 'outline',
}: {
  applicationId: string;
  mode: LedgerDialogMode;
  suggestedTotal?: number | null;
  suggestedCurrency?: string;
  currency?: string | null;
  remaining?: number | null;
  remainingLabel?: string | null;
  today: string;
  variant?: 'primary' | 'outline';
}) {
  const t = useTranslations('crm');
  const { pending, error, setError, run } = useWorkflowAction();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethodName>('cash');

  const form = useRef<HTMLFormElement>(null);
  const Icon = ICON[mode];
  const isAccount = mode === 'setUp' || mode === 'edit';

  function close() {
    setOpen(false);
    setError(null);
    setAmount('');
  }

  /**
   * A local check so the button can be disabled before a round trip. It is a
   * courtesy and nothing more — the same rule is enforced twice on the server
   * and once in the database, and this comment is here so nobody later treats
   * it as the enforcement.
   */
  const typed = Number(amount.replace(',', '.'));
  const amountValid = amount.trim() !== '' && Number.isFinite(typed) && typed > 0;
  const overBalance =
    mode === 'record' && amountValid && remaining !== null && remaining !== undefined
      ? typed > remaining
      : false;

  function submit() {
    setError(null);
    const element = form.current;
    if (!element) return;
    const formData = new FormData(element);
    formData.set('applicationId', applicationId);

    const action: () => Promise<ActionResult<unknown>> =
      mode === 'record'
        ? () => recordLedgerPayment(formData)
        : mode === 'setUp'
          ? () => openPaymentAccount(formData)
          : () => updatePaymentAccount(formData);

    // See `useWorkflowAction`: the spinner belongs to the mutation, not to the
    // page repaint that follows it.
    void run(action, close);
  }

  return (
    <>
      <Button size="sm" variant={variant} onClick={() => setOpen(true)}>
        <Icon aria-hidden />
        {t(`payment.action.${mode}`)}
      </Button>

      <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t(`payment.dialog.${mode}.title`)}</DialogTitle>
            <DialogDescription>{t(`payment.dialog.${mode}.description`)}</DialogDescription>
          </DialogHeader>

          <form ref={form} className="flex flex-col gap-4">
            {isAccount ? (
              <>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="totalDue">{t('payment.field.totalDue')}</Label>
                  <Input
                    id="totalDue"
                    name="totalDue"
                    inputMode="decimal"
                    defaultValue={suggestedTotal != null ? String(suggestedTotal) : ''}
                    placeholder="3000"
                  />
                  {/* Said plainly, because a prefilled figure the admin did not
                      choose should announce where it came from. */}
                  {mode === 'setUp' && suggestedTotal != null && (
                    <p className="text-2xs leading-relaxed text-muted-foreground">
                      {t('payment.field.totalDueHint')}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <Label htmlFor="currency">{t('payment.field.currency')}</Label>
                  <select
                    id="currency"
                    name="currency"
                    defaultValue={currency ?? suggestedCurrency ?? 'USD'}
                    // Locked once money exists: relabelling a currency would
                    // relabel receipts already issued. The server refuses it
                    // too, and so does the database.
                    disabled={mode === 'edit' && Boolean(currency) && remaining !== null}
                    className="h-10 rounded-xl border border-border bg-card px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                  >
                    {PAYMENT_CURRENCIES.map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : (
              <>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="amount">{t('payment.field.amount')}</Label>
                  <Input
                    id="amount"
                    name="amount"
                    inputMode="decimal"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                    placeholder="500"
                  />
                  {remainingLabel && (
                    <p className="text-2xs leading-relaxed text-muted-foreground">
                      {t('payment.field.remainingHint', { amount: remainingLabel })}
                    </p>
                  )}
                  {overBalance && (
                    <p role="alert" className="text-2xs text-destructive">
                      {t('errors.exceedsBalance')}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <Label htmlFor="paidOn">{t('payment.field.paidOn')}</Label>
                  <Input id="paidOn" name="paidOn" type="date" defaultValue={today} />
                  <p className="text-2xs leading-relaxed text-muted-foreground">
                    {t('payment.field.paidOnHint')}
                  </p>
                </div>

                <fieldset className="flex flex-col gap-2">
                  <legend className="mb-1 text-sm font-medium">
                    {t('payment.methodLabel')}
                  </legend>
                  {/* A radio group, not a select: four options, and they match
                      the four tick boxes on the paper receipt. */}
                  <div className="grid gap-2 sm:grid-cols-2">
                    {PAYMENT_METHODS.map((name) => (
                      <label
                        key={name}
                        className="flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm"
                      >
                        <input
                          type="radio"
                          name="method"
                          value={name}
                          checked={method === name}
                          onChange={() => setMethod(name)}
                        />
                        {t(`payment.methods.${name}`)}
                      </label>
                    ))}
                  </div>
                </fieldset>

                <div className="flex flex-col gap-2">
                  <Label htmlFor="reference">{t('payment.referenceLabel')}</Label>
                  <Input id="reference" name="reference" maxLength={60} />
                  <p className="text-2xs leading-relaxed text-muted-foreground">
                    {t('payment.referenceHint')}
                  </p>
                </div>
              </>
            )}
          </form>

          {error && (
            <p role="alert" className="text-xs text-destructive">
              {t(error.replace(/^crm\./, ''))}
            </p>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={close} disabled={pending}>
              {t('actions.cancel')}
            </Button>
            <Button
              variant="primary"
              loading={pending}
              disabled={mode === 'record' && (!amountValid || overBalance)}
              onClick={submit}
            >
              {t(`payment.dialog.${mode}.cta`)}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
