'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Pencil, Plus } from 'lucide-react';
import { useWorkflowAction } from '@/lib/hooks/use-workflow-action';
import type { ActionResult } from '@/types';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { createAgency, updateAgency } from '../server/actions';

/**
 * CREATE OR EDIT AN AGENCY
 *
 * One dialog for both, because the fields are identical and two components
 * would drift the first time somebody adds a field to one of them. The mode
 * decides the title, the button and which action is called — nothing else.
 *
 * WHAT IS NOT IN THIS FORM
 *
 * `status`. Activating or suspending an agency revokes or grants a whole
 * company's access to the product (`is_active_partner()` joins to
 * `agencies.status`), and that must never be a side effect of correcting a
 * phone number. It has its own control, on the detail page, behind its own
 * confirmation.
 *
 * COMMISSION IS ENTERED AS A PERCENTAGE. The column is a fraction with a
 * `between 0 and 1` CHECK, but nobody negotiating a partner agreement says
 * "zero point one". The action divides by 100, once, so the conversion lives in
 * exactly one place.
 */
export type AgencyFormValues = {
  id: string;
  name: string;
  legalName: string;
  country: string;
  contactEmail: string;
  contactPhone: string;
  /** Already converted from the stored fraction by the caller. */
  commissionPercent: number;
  /** `yyyy-mm-dd`, or empty. */
  contractSignedAt: string;
};

const EMPTY: AgencyFormValues = {
  id: '',
  name: '',
  legalName: '',
  country: '',
  contactEmail: '',
  contactPhone: '',
  commissionPercent: 0,
  contractSignedAt: '',
};

export function AgencyFormDialog({
  mode,
  agency,
}: {
  mode: 'create' | 'edit';
  /** Required for `edit`; ignored for `create`. */
  agency?: AgencyFormValues;
}) {
  const t = useTranslations('admin.agencies');
  const tCrm = useTranslations('crm');
  const { pending, error, setError, run } = useWorkflowAction();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<AgencyFormValues>(agency ?? EMPTY);

  function openDialog() {
    // Re-seeded on every open rather than once at mount: the row behind this
    // button may have been edited by someone else since the page rendered.
    setForm(agency ?? EMPTY);
    setError(null);
    setOpen(true);
  }

  function submit() {
    setError(null);

    const data = new FormData();
    if (mode === 'edit') data.set('id', form.id);
    data.set('name', form.name);
    data.set('legalName', form.legalName);
    data.set('country', form.country);
    data.set('contactEmail', form.contactEmail);
    data.set('contactPhone', form.contactPhone);
    data.set('commissionPercent', String(form.commissionPercent));
    data.set('contractSignedAt', form.contractSignedAt);

    // See `useWorkflowAction`: the spinner belongs to the mutation, not to the
    // page repaint that follows it.
    const action: () => Promise<ActionResult<unknown>> =
      mode === 'edit' ? () => updateAgency(data) : () => createAgency(data);
    void run(action, () => setOpen(false));
  }

  const set = <K extends keyof AgencyFormValues>(key: K, value: AgencyFormValues[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  return (
    <>
      <Button size="sm" variant={mode === 'edit' ? 'outline' : 'primary'} onClick={openDialog}>
        {mode === 'edit' ? <Pencil aria-hidden /> : <Plus aria-hidden />}
        {mode === 'edit' ? t('edit') : t('add')}
      </Button>

      <Dialog open={open} onOpenChange={(next) => (next ? undefined : setOpen(false))}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{mode === 'edit' ? t('editTitle') : t('createTitle')}</DialogTitle>
            <DialogDescription>
              {mode === 'edit' ? t('editHelp') : t('createHelp')}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="agency-name">{t('fields.name')}</Label>
              <Input
                id="agency-name"
                required
                value={form.name}
                onChange={(event) => set('name', event.target.value)}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="agency-legal-name">{t('fields.legalName')}</Label>
              <Input
                id="agency-legal-name"
                required
                value={form.legalName}
                onChange={(event) => set('legalName', event.target.value)}
              />
              <p className="text-2xs text-muted-foreground">{t('fields.legalNameHint')}</p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="agency-country">{t('fields.country')}</Label>
                <Input
                  id="agency-country"
                  required
                  maxLength={2}
                  value={form.country}
                  // Uppercased as typed: the column CHECK is `^[A-Z]{2}$`, and
                  // an admin typing "ma" should not meet a validation error for
                  // something the field can fix itself.
                  onChange={(event) => set('country', event.target.value.toUpperCase())}
                  className="font-mono uppercase"
                />
                <p className="text-2xs text-muted-foreground">{t('fields.countryHint')}</p>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="agency-commission">{t('fields.commission')}</Label>
                <Input
                  id="agency-commission"
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  inputMode="decimal"
                  value={form.commissionPercent}
                  onChange={(event) =>
                    set('commissionPercent', Number(event.target.value) || 0)
                  }
                />
                <p className="text-2xs text-muted-foreground">{t('fields.commissionHint')}</p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="agency-email">{t('fields.contactEmail')}</Label>
                <Input
                  id="agency-email"
                  type="email"
                  value={form.contactEmail}
                  onChange={(event) => set('contactEmail', event.target.value)}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="agency-phone">{t('fields.contactPhone')}</Label>
                <Input
                  id="agency-phone"
                  type="tel"
                  value={form.contactPhone}
                  onChange={(event) => set('contactPhone', event.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="agency-contract">{t('fields.contractSignedAt')}</Label>
              <Input
                id="agency-contract"
                type="date"
                value={form.contractSignedAt}
                onChange={(event) => set('contractSignedAt', event.target.value)}
              />
              <p className="text-2xs text-muted-foreground">{t('fields.contractHint')}</p>
            </div>

            {mode === 'create' && (
              <p className="rounded-xl border border-gold/35 bg-gold-soft/50 p-3 text-xs leading-relaxed">
                {t('createPendingNotice')}
              </p>
            )}
          </div>

          {error && (
            <p role="alert" className="text-xs text-destructive">
              {t(error.replace(/^admin\.agencies\./, ''))}
            </p>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              {tCrm('actions.cancel')}
            </Button>
            <Button variant="primary" loading={pending} onClick={submit}>
              {mode === 'edit' ? t('saveChanges') : t('createCta')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
