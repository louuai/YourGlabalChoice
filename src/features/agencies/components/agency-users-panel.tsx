import { getTranslations } from 'next-intl/server';
import { MailWarning, UserCog, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { DataTable, Td, Th, Tr } from '@/components/dashboard/data-table';
import { EmptyState } from '@/components/ui/states';
import { formatDate, formatRelative } from '@/lib/format';
import type { AgencyUser } from '@/lib/data/types';
import type { Locale } from '@/i18n/routing';
import { AgencyUserActions } from './agency-user-actions';

/**
 * WHO CAN SIGN IN FOR THIS AGENCY
 *
 * THE COLUMN THAT MATTERS IS "LAST SIGN-IN". Name and email an admin already
 * knows — they typed one of them to attach the person. What they cannot know is
 * whether the account was ever actually used, and that is the difference
 * between "the agency is set up" and "the agency thinks it is set up while
 * somebody stares at a login page". An account that has never been used is
 * called out explicitly rather than shown as an em-dash.
 *
 * READ-ONLY FOR A PARTNER. The same panel renders on the partner's own settings
 * screen, where it answers "who else at my agency has access" — a legitimate
 * question, and one `agency_users()` already permits for an ACTIVE partner
 * asking about their own agency. `canManage` decides whether the controls
 * appear; the SERVER decides whether they work.
 */
export async function AgencyUsersPanel({
  users,
  agencyId,
  locale,
  canManage,
}: {
  users: AgencyUser[];
  agencyId: string;
  locale: Locale;
  /**
   * Admin only. Hiding the controls is presentation — every action re-checks
   * the role, and `assign_role()` re-derives it inside the database.
   */
  canManage: boolean;
}) {
  const t = await getTranslations('admin.agencies.users');

  if (users.length === 0) {
    return (
      <EmptyState
        icon={Users}
        size="sm"
        title={t('emptyTitle')}
        description={canManage ? t('emptyBody') : t('emptyBodyPartner')}
      />
    );
  }

  return (
    <DataTable
      head={
        <tr>
          <Th>{t('columns.person')}</Th>
          <Th>{t('columns.added')}</Th>
          <Th>{t('columns.lastSignIn')}</Th>
          {canManage && <Th className="text-end">{t('columns.actions')}</Th>}
        </tr>
      }
    >
      {users.map((member) => (
        <Tr key={member.id}>
          <Td>
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium">
                {member.fullName ?? t('unnamed')}
              </span>
              <span className="truncate text-2xs text-muted-foreground">{member.email}</span>
            </span>
          </Td>
          <Td className="text-2xs text-muted-foreground">
            {formatDate(member.createdAt, locale)}
          </Td>
          <Td>
            {member.lastSignInAt ? (
              <span className="text-2xs text-muted-foreground">
                {formatRelative(member.lastSignInAt, locale)}
              </span>
            ) : (
              /* Icon plus words — never colour alone. */
              <Badge variant="warning" size="sm">
                <MailWarning aria-hidden />
                {t('neverSignedIn')}
              </Badge>
            )}
          </Td>
          {canManage && (
            <Td>
              <div className="flex justify-end">
                <AgencyUserActions
                  userId={member.id}
                  personName={member.fullName ?? member.email}
                  agencyId={agencyId}
                />
              </div>
            </Td>
          )}
        </Tr>
      ))}
    </DataTable>
  );
}

/** The icon the section header uses, exported so the page does not guess. */
export const AGENCY_USERS_ICON = UserCog;
