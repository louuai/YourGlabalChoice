'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check } from 'lucide-react';
import { useWorkflowAction } from '@/lib/hooks/use-workflow-action';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { updateOwnProfile } from '../server/profile-actions';

/**
 * YOUR OWN DETAILS
 *
 * TWO EDITABLE FIELDS, AND THE REST DELIBERATELY READ-ONLY. The email address
 * is shown but not editable — changing it means re-verifying it, which belongs
 * to Supabase Auth, not to a profile update. Role and agency are not on this
 * form at all: `profiles_update_self` has a WITH CHECK that pins both to what
 * the caller already has, so a request naming them is refused by the database.
 * There is nowhere to put them, which is the strongest version of "the partner
 * never submits agency_id as a trusted field".
 *
 * The success flag clears on the next edit rather than on a timer — a "Saved"
 * that vanishes on its own leaves somebody unsure whether it happened.
 */
export function PartnerProfileForm({
  fullName,
  phone,
  email,
}: {
  fullName: string;
  phone: string;
  /** Read-only. Shown because the account is identified by it. */
  email: string;
}) {
  const t = useTranslations('partner.settings');
  const { pending, error, fieldErrors, run } = useWorkflowAction();
  const [saved, setSaved] = useState(false);

  function submit(formData: FormData) {
    setSaved(false);
    // See `useWorkflowAction`: the spinner belongs to the mutation, not to the
    // page repaint that follows it.
    void run(() => updateOwnProfile(formData), () => setSaved(true));
  }

  return (
    <form action={submit} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="profile-full-name">{t('fields.fullName')}</Label>
          <Input
            id="profile-full-name"
            name="fullName"
            required
            defaultValue={fullName}
            onChange={() => setSaved(false)}
            aria-invalid={fieldErrors.fullName ? true : undefined}
          />
          {fieldErrors.fullName?.[0] && (
            <p role="alert" className="text-2xs text-destructive">
              {fieldErrors.fullName[0]}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="profile-phone">{t('fields.phone')}</Label>
          <Input
            id="profile-phone"
            name="phone"
            type="tel"
            defaultValue={phone}
            onChange={() => setSaved(false)}
          />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="profile-email">{t('fields.email')}</Label>
        {/*
          `disabled`, not `readOnly`: a read-only input still submits, and this
          value must never reach the action — the action does not accept it, and
          a field that looks submittable but is ignored is a lie.
        */}
        <Input id="profile-email" value={email} disabled />
        <p className="text-2xs text-muted-foreground">{t('fields.emailHint')}</p>
      </div>

      {error && (
        <p role="alert" className="text-xs text-destructive">
          {t(error.replace(/^partner\.settings\./, ''))}
        </p>
      )}

      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" loading={pending}>
          {t('save')}
        </Button>
        {saved && (
          <span role="status" className="flex items-center gap-1.5 text-xs text-success">
            <Check aria-hidden className="size-3.5" />
            {t('saved')}
          </span>
        )}
      </div>
    </form>
  );
}
