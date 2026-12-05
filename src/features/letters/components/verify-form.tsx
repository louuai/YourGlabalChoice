'use client';

import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ShieldCheck } from 'lucide-react';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { verifyLetterSchema, type VerifyLetterInput } from '../schemas';

/** Public letter lookup. Phase 2 resolves the reference against Supabase. */
export function VerifyForm({ defaultReference = '' }: { defaultReference?: string }) {
  const t = useTranslations('verify');
  const tCommon = useTranslations('common');

  const form = useForm<VerifyLetterInput>({
    resolver: zodResolver(verifyLetterSchema),
    defaultValues: { reference: defaultReference },
    mode: 'onSubmit',
  });

  async function onSubmit(values: VerifyLetterInput) {
    console.info('verify request', values);
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        <div className="flex flex-col gap-3 sm:flex-row">
          <FormField
            control={form.control}
            name="reference"
            render={({ field }) => (
              <FormItem className="flex-1">
                <FormControl>
                  <Input
                    placeholder={t('placeholder')}
                    aria-label={t('title')}
                    className="h-13 font-mono uppercase tracking-wider"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <Button type="submit" size="lg" loading={form.formState.isSubmitting}>
            <ShieldCheck />
            {t('action')}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {t('helper')} · {tCommon('phase1Notice')}
        </p>
      </form>
    </Form>
  );
}
