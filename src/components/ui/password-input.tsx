'use client';

import * as React from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Input } from './input';
import { cn } from '@/lib/utils';

/**
 * A PASSWORD FIELD YOU CAN READ BACK
 * ==================================
 *
 * Every password input in the product goes through this one, so the reveal
 * control behaves the same on sign-in, on registration and in the admin's
 * "create a partner account" dialog. Somebody typing a password they will use
 * once should be able to check it before submitting; somebody typing it twice
 * should be able to see WHY the two do not match.
 *
 * IT REVEALS, IT DOES NOT REMEMBER. The toggle flips `type` and nothing else —
 * no state is stored, nothing is copied anywhere, and the field is still a
 * real `<input type="password">` whenever it is hidden, so password managers
 * and `autoComplete` keep working exactly as they did.
 *
 * The control resets to hidden on every mount, which is what you want on a
 * shared screen: a revealed password must not survive a navigation.
 *
 * RTL: `end-2` and `pe-11`, never `right-` or `pr-`. The eye sits at the end
 * of the field in Latin scripts and at its start in Arabic, which is where the
 * end of the field actually is.
 */
export function PasswordInput({
  className,
  ...props
}: Omit<React.ComponentProps<typeof Input>, 'type'>) {
  const t = useTranslations('auth');
  const [visible, setVisible] = React.useState(false);
  const Icon = visible ? EyeOff : Eye;

  return (
    <div className="relative">
      <Input
        {...props}
        type={visible ? 'text' : 'password'}
        // Room for the button, on the end side so it flips under RTL.
        className={cn('pe-11', className)}
      />
      <button
        type="button"
        // `tabIndex={-1}` deliberately NOT set: somebody who cannot use a
        // mouse has the most reason to want to check what they typed.
        onClick={() => setVisible((shown) => !shown)}
        aria-pressed={visible}
        aria-label={visible ? t('hidePassword') : t('showPassword')}
        className={cn(
          'absolute inset-y-0 end-0 flex w-11 items-center justify-center rounded-e-xl',
          'text-muted-foreground transition-colors hover:text-foreground',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
        )}
      >
        <Icon className="size-4" aria-hidden />
      </button>
    </div>
  );
}
