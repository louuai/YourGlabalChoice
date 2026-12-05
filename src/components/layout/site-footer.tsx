import { useTranslations } from 'next-intl';
import { ArrowUpRight, Mail, MapPin, Phone } from 'lucide-react';
import { Container } from '@/components/shared/container';
import { Logo } from '@/components/shared/logo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Link } from '@/i18n/navigation';
import { publicFooterNav } from '@/config/navigation';
import { publishedContact, publishedSocial, siteConfig } from '@/config/site';

/**
 * Footer.
 *
 * Opens with an oversized wordmark set in the accent serif — the last thing a
 * visitor sees should be the brand, not a sitemap. Links sit under it in a
 * quiet three-column grid, and the contact details are real links rather than
 * decorative text.
 */
export function SiteFooter() {
  const t = useTranslations();
  const year = new Date().getFullYear();
  const social = publishedSocial();

  // A placeholder phone number on an admissions site is worse than none, so
  // unpublished rows are filtered out rather than shown with dummy digits.
  const { address, email, phone } = publishedContact();
  const contact = [
    { icon: MapPin, label: address.value, href: null, show: address.published },
    { icon: Mail, label: email.value, href: `mailto:${email.value}`, show: email.published },
    { icon: Phone, label: phone.value, href: `tel:${phone.value}`, show: phone.published },
  ].filter((row) => row.show);

  return (
    <footer className="relative overflow-hidden bg-surface-inverse text-surface-inverse-foreground">
      <div aria-hidden className="bg-grid-dark mask-fade-b absolute inset-0" />
      <div
        aria-hidden
        className="absolute -top-48 start-1/3 size-[42rem] rounded-full bg-accent/12 blur-3xl"
      />
      <div aria-hidden className="bg-grain pointer-events-none absolute inset-0 opacity-20" />

      <Container className="relative">
        {/* brand mark */}
        <div className="flex flex-col gap-8 border-b border-white/10 py-16 md:py-20">
          <Logo tone="inverse" showWordmark={false} />
          <p className="max-w-4xl text-display-sm text-white">
            {t('footer.statementLead')}{' '}
            <span className="accent-serif text-gradient-gold">
              {t('footer.statementEmphasis')}
            </span>
          </p>
          <div className="flex flex-wrap gap-3">
            <Button asChild variant="onDark" size="lg">
              <Link href="/apply">{t('common.applyNow')}</Link>
            </Button>
            <Button asChild variant="outlineOnDark" size="lg">
              <Link href="/contact">{t('common.talkToAdvisor')}</Link>
            </Button>
          </div>
        </div>

        {/* columns */}
        <div className="grid gap-12 py-16 lg:grid-cols-12 lg:gap-10">
          <div className="flex flex-col gap-6 lg:col-span-4">
            <p className="max-w-sm text-sm leading-relaxed text-white/65">
              {t('footer.tagline')}
            </p>
            <ul className="flex flex-col gap-3.5 text-sm">
              {contact.map((item) => (
                <li key={item.label} className="flex items-center gap-3 text-white/65">
                  <item.icon className="size-4 shrink-0 text-gold" />
                  {item.href ? (
                    <a className="transition-colors hover:text-white" href={item.href}>
                      {item.label}
                    </a>
                  ) : (
                    <span>{item.label}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div className="grid gap-10 sm:grid-cols-3 lg:col-span-5">
            {publicFooterNav.map((section) => (
              <div key={section.titleKey} className="flex flex-col gap-5">
                <h3 className="text-2xs font-semibold uppercase text-white/60">
                  {section.titleKey ? t(section.titleKey) : null}
                </h3>
                <ul className="flex flex-col gap-3">
                  {section.items.map((item) => (
                    <li key={`${section.titleKey}-${item.href}`}>
                      <Link
                        href={item.href}
                        className="group inline-flex items-center gap-1 text-sm text-white/60 transition-colors hover:text-white"
                      >
                        {t(item.labelKey)}
                        <ArrowUpRight className="size-3 opacity-0 transition-opacity group-hover:opacity-60 rtl:-scale-x-100" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-4 lg:col-span-3">
            <h3 className="text-2xs font-semibold uppercase text-white/60">
              {t('footer.newsletterTitle')}
            </h3>
            <p className="text-sm leading-relaxed text-white/65">{t('footer.newsletterBody')}</p>
            <form className="flex flex-col gap-3">
              <Input
                type="email"
                required
                placeholder={t('footer.emailPlaceholder')}
                aria-label={t('footer.emailPlaceholder')}
                className="border-white/15 bg-white/5 text-white placeholder:text-white/60 hover:border-white/25 focus-visible:border-white/40 focus-visible:ring-white/10"
              />
              <Button type="submit" variant="gold" className="shrink-0">
                {t('footer.subscribe')}
              </Button>
            </form>
          </div>
        </div>

        {/*
         * THE SOCIAL ROW.
         *
         * Driven by `publishedSocial()`, which filters to profiles that have
         * both a real URL and `published: true`. A profile with an empty URL
         * therefore renders nothing at all rather than a link to the network's
         * home page — which is what "we'll add it later" usually ships as.
         *
         * The whole row disappears when none qualify, so an empty state never
         * has to be designed.
         */}
        {social.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-8">
            {social.map((profile) => (
              <a
                key={profile.id}
                href={profile.url}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm text-white/75 transition-colors hover:border-white/35 hover:bg-white/10 hover:text-white"
              >
                {profile.label}
              </a>
            ))}
          </div>
        )}

        <div className="flex flex-col-reverse items-center justify-between gap-4 border-t border-white/10 py-8 text-sm text-white/60 sm:flex-row">
          <p>
            © {year} {siteConfig.legalName}. {t('footer.rights')}
          </p>
          <p>{t('footer.builtWith')}</p>
        </div>
      </Container>
    </footer>
  );
}
