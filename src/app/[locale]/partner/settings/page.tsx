import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Building2, ShieldCheck, UserCog, UserRound } from 'lucide-react';
import { DashboardPageHeader } from '@/components/layout/page-shell';
import { CrmSection, CrmField } from '@/components/dashboard/crm-section';
import { MockDataNotice } from '@/components/dashboard/mock-data-notice';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import { formatDate } from '@/lib/format';
import { AgencyAccessNotice } from '@/features/agencies/components/agency-access-notice';
import { AgencyStatusBadge } from '@/features/agencies/components/agency-status-badge';
import { AgencyUsersPanel } from '@/features/agencies/components/agency-users-panel';
import { PartnerProfileForm } from '@/features/agencies/components/partner-profile-form';
import type { Locale } from '@/i18n/routing';

export const dynamic = 'force-dynamic';

/**
 * PARTNER — SETTINGS
 * ==================
 *
 * Three questions, in the order a partner actually asks them: who am I, what
 * agency am I working for, and who else here has access.
 *
 * IDENTITY IS RESOLVED SERVER-SIDE, ALWAYS. `requireRole('partner')` returns
 * the profile row read from the database after `auth.getUser()` validated the
 * JWT, so `user.id` and `user.agencyId` are facts about the session rather than
 * values that travelled through a form. Nothing on this page accepts an agency
 * id from anywhere: `repositoryContext(user)` builds it and the repository
 * scopes on it.
 *
 * WHAT IS ABSENT, AND WHY
 *
 *   commission        revoked from `authenticated` at COLUMN level, so the
 *                     partner who owns the agency row cannot read their own
 *                     rate even by calling PostgREST directly. It is not
 *                     hidden here; it is unreachable from here.
 *   agency editing    the name, country and contract are the commercial
 *                     relationship, and an agency editing its own record is an
 *                     agency editing the terms it was signed on. `agencies` has
 *                     no partner UPDATE policy at all.
 *   member management adding and removing colleagues is an admin act — every
 *                     path runs through `assign_role()`, which refuses a
 *                     non-admin inside the database. The list is shown
 *                     read-only, because "who else has access" is a reasonable
 *                     question for the person whose pipeline it is.
 *
 * A SUSPENDED OR PENDING AGENCY reads nothing, including its own row, so this
 * page leads with the access notice and the agency block degrades to a
 * sentence rather than a blank card that looks broken.
 */
export default async function PartnerSettingsPage({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const user = await requireRole('partner');
  const ctx = repositoryContext(user);
  const repos = getRepositories();

  const t = await getTranslations('partner.settings');
  const tAgency = await getTranslations('admin.agencies');
  const tUsers = await getTranslations('admin.agencies.users');

  /**
   * Non-null for a partner — `profiles_role_agency_ck` guarantees it — but
   * typed nullable because the same field is null for an admin. Narrowed rather
   * than asserted, so a future role change cannot turn a `!` into a crash.
   */
  const agencyId = user.agencyId;

  const [agency, colleagues] = await Promise.all([
    agencyId ? repos.partners.getById(ctx, agencyId) : null,
    agencyId ? repos.partners.users(ctx, agencyId) : [],
  ]);

  return (
    <>
      <DashboardPageHeader title={t('title')} description={t('subtitle')} />
      <MockDataNotice />
      <AgencyAccessNotice />

      <div className="grid gap-4 xl:grid-cols-2">
        <CrmSection title={t('sections.profile')} icon={UserRound}>
          <PartnerProfileForm
            fullName={user.fullName ?? ''}
            phone={user.phone ?? ''}
            email={user.email}
          />
        </CrmSection>

        <CrmSection title={t('sections.agency')} icon={Building2}>
          {agency ? (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-base font-medium">{agency.name}</span>
                <AgencyStatusBadge status={agency.status} />
              </div>

              <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
                <CrmField label={tAgency('fields.legalName')} value={agency.legal_name} />
                <CrmField label={tAgency('columns.country')} value={agency.country} mono />
                <CrmField label={tAgency('fields.contactEmail')} value={agency.contact_email} />
                <CrmField label={tAgency('fields.contactPhone')} value={agency.contact_phone} />
                <CrmField
                  label={tAgency('fields.created')}
                  value={formatDate(agency.created_at, locale)}
                />
              </dl>

              <p className="flex items-start gap-1.5 border-t border-border pt-4 text-2xs leading-relaxed text-muted-foreground">
                <ShieldCheck aria-hidden className="mt-0.5 size-3 shrink-0" />
                {t('agencyReadOnly')}
              </p>
            </div>
          ) : (
            <p className="max-w-prose text-xs leading-relaxed text-muted-foreground">
              {t('agencyUnavailable')}
            </p>
          )}
        </CrmSection>
      </div>

      <CrmSection title={tUsers('sectionTitlePartner')} icon={UserCog} className="mt-4">
        {/* `canManage={false}`: the controls are absent, and every action they
            would call refuses a partner at three layers regardless. */}
        <AgencyUsersPanel
          users={colleagues}
          agencyId={agencyId ?? ''}
          locale={locale}
          canManage={false}
        />
      </CrmSection>
    </>
  );
}
