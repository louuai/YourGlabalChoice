'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { CheckCircle2, MailCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/components/ui/password-input';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { registerPartnerAgency } from '../server/registration-actions';

/**
 * BECOME A PARTNER — THE FORM ITSELF
 *
 * Two blocks, because the applicant is supplying two different things: the
 * AGENCY (a company) and THEMSELVES (the person who will sign in). Running them
 * together as one flat list of eight inputs is what makes signup forms feel
 * like paperwork; the headings do the explaining so the fields do not have to.
 *
 * WHAT HAPPENS AFTER SUBMIT IS THE HONEST PART
 *
 * Registering does NOT grant access. The agency is created `pending`, an admin
 * reviews it, and only then does anything open up. So the success state says
 * exactly that rather than "welcome to your dashboard" — a partner who signs in
 * expecting a workspace and finds a review notice has been misled by the form,
 * not by the product.
 *
 * TWO SUCCESS STATES, because Supabase has two configurations:
 *   'ready'         the account is live; they can sign in now and see the
 *                   review notice.
 *   'confirmEmail'  they must confirm their address first; registration
 *                   completes automatically on that first sign-in.
 * Both end in the same place, and both say so.
 *
 * FIELD ERRORS ARE RENDERED PER FIELD. The action returns `fieldErrors` from
 * Zod's flatten, and a form that answers "check the values and try again" for
 * a mistyped country code is a form people abandon.
 */
/**
 * A labelled input plus its error, so eight fields are not eight repeats.
 *
 * DEFINED AT MODULE LEVEL, NOT INSIDE THE FORM. A component declared in another
 * component's body gets a new type identity on every render, so React unmounts
 * and remounts the whole subtree — which throws away focus and any text the
 * user was mid-way through typing. It only bites when the parent re-renders
 * (here: on submit, or when errors arrive), which is exactly when somebody is
 * about to correct a field.
 */
function Field({
  name,
  label,
  type = 'text',
  hint,
  error,
  ...rest
}: {
  name: string;
  label: string;
  type?: string;
  hint?: string;
  error?: string;
} & Omit<React.ComponentProps<typeof Input>, 'name' | 'type'>) {
  // A password field is the same field with a reveal control, so the choice
  // lives here rather than in eight call sites.
  const Control = type === 'password' ? PasswordInput : Input;
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`partner-${name}`}>{label}</Label>
      <Control
        id={`partner-${name}`}
        name={name}
        {...(type === 'password' ? {} : { type })}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `partner-${name}-error` : undefined}
        {...rest}
      />
      {error ? (
        <p id={`partner-${name}-error`} role="alert" className="text-2xs text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p className="text-2xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

export function PartnerRegistrationForm() {
  const t = useTranslations('partners.register');
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [done, setDone] = useState<{ status: 'ready' | 'confirmEmail'; email: string } | null>(
    null,
  );

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setError(null);
    setFieldErrors({});

    startTransition(async () => {
      const result = await registerPartnerAgency(formData);
      if (!result.ok) {
        setError(result.error);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }
      setDone(result.data);
    });
  }

  if (done) {
    const Icon = done.status === 'ready' ? CheckCircle2 : MailCheck;
    return (
      <Card variant="premium" padding="lg" className="mx-auto max-w-2xl">
        <div className="flex flex-col items-center gap-4 text-center">
          <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-success/12 text-success">
            <Icon className="size-6" aria-hidden />
          </span>
          <h3 className="font-display text-2xl">{t(`done.${done.status}.title`)}</h3>
          <p className="max-w-prose leading-relaxed text-muted-foreground">
            {t(`done.${done.status}.body`, { email: done.email })}
          </p>
          {/*
            The same sentence in both states, and the most important one on the
            page: registering is not being approved.
          */}
          <p className="max-w-prose rounded-xl border border-gold/35 bg-gold-soft/50 p-3 text-sm leading-relaxed">
            {t('done.reviewNotice')}
          </p>
          {/*
            READY MEANS SIGNED IN. The action creates the account already
            confirmed and establishes the session, so sending them to a login
            form would ask for a password they typed thirty seconds ago. The
            fallback path — an address still to confirm — keeps the login link,
            because there is nothing else they can do yet.
          */}
          <Button asChild variant="outline">
            {done.status === 'ready' ? (
              <Link href={routes.partner.root}>{t('done.openSpace')}</Link>
            ) : (
              <Link href={routes.login}>{t('done.signIn')}</Link>
            )}
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card variant="premium" padding="lg" className="mx-auto max-w-2xl">
      {/*
        `onSubmit`, NOT `action`. React resets an uncontrolled form once a
        function passed to `action` has run, which on this eight-field form
        meant one mistyped country code emptied the other seven. Handling
        submit ourselves leaves the DOM alone, so a correction is a correction.

        Nothing is lost: `action` only degrades gracefully for a SERVER action
        reference, and `submit` is a client function, so there was never a
        no-JavaScript path here.
      */}
      <form onSubmit={submit} className="flex flex-col gap-6">
        <section className="flex flex-col gap-4">
          <h3 className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            {t('agencyHeading')}
          </h3>

          <Field error={fieldErrors.name?.[0]} name="name" label={t('fields.name')} required autoComplete="organization" />
          <Field
            error={fieldErrors.legalName?.[0]}
            name="legalName"
            label={t('fields.legalName')}
            hint={t('fields.legalNameHint')}
            required
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              error={fieldErrors.country?.[0]}
              name="country"
              label={t('fields.country')}
              hint={t('fields.countryHint')}
              maxLength={2}
              required
              className="font-mono uppercase"
              autoComplete="country"
            />
            <Field
              error={fieldErrors.contactPhone?.[0]}
              name="contactPhone"
              label={t('fields.phone')}
              type="tel"
              autoComplete="tel"
            />
          </div>
        </section>

        <section className="flex flex-col gap-4 border-t border-border pt-6">
          <h3 className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            {t('accountHeading')}
          </h3>

          <Field error={fieldErrors.fullName?.[0]} name="fullName" label={t('fields.fullName')} required autoComplete="name" />
          <Field
            error={fieldErrors.email?.[0]}
            name="email"
            label={t('fields.email')}
            type="email"
            hint={t('fields.emailHint')}
            required
            autoComplete="email"
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              error={fieldErrors.password?.[0]}
              name="password"
              label={t('fields.password')}
              type="password"
              required
              autoComplete="new-password"
            />
            <Field
              error={fieldErrors.confirmPassword?.[0]}
              name="confirmPassword"
              label={t('fields.confirmPassword')}
              type="password"
              required
              autoComplete="new-password"
            />
          </div>
        </section>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {t(error.replace(/^partners\.register\./, ''))}
          </p>
        )}

        <div className="flex flex-col gap-3">
          <Button type="submit" size="lg" loading={pending}>
            {t('submit')}
          </Button>
          <p className="text-2xs leading-relaxed text-muted-foreground">{t('reviewHint')}</p>
        </div>
      </form>
    </Card>
  );
}
