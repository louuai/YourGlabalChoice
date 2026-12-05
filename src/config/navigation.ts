import type { NavIconName } from './icons';

/**
 * `labelKey` is a next-intl message key, never a literal string —
 * navigation must translate for EN / FR / AR without touching this file.
 */
export type NavItem = {
  labelKey: string;
  href: string;
  icon?: NavIconName;
  badgeKey?: string;
  children?: NavItem[];
};

export type NavSection = {
  titleKey?: string;
  items: NavItem[];
};

export const publicNav: NavItem[] = [
  { labelKey: 'nav.about', href: '/about' },
  { labelKey: 'nav.programs', href: '/programs' },
  { labelKey: 'nav.admissions', href: '/admissions' },
  { labelKey: 'nav.partners', href: '/partners' },
  { labelKey: 'nav.contact', href: '/contact' },
];

export const publicFooterNav: NavSection[] = [
  {
    titleKey: 'footer.explore',
    items: [
      { labelKey: 'nav.about', href: '/about' },
      { labelKey: 'nav.programs', href: '/programs' },
      { labelKey: 'nav.admissions', href: '/admissions' },
      { labelKey: 'nav.recognition', href: '/recognition' },
      { labelKey: 'nav.verify', href: '/verify' },
    ],
  },
  {
    titleKey: 'footer.forPartners',
    items: [
      { labelKey: 'nav.partners', href: '/partners' },
      { labelKey: 'nav.partnerLogin', href: '/login' },
      { labelKey: 'nav.becomePartner', href: '/partners#apply' },
    ],
  },
  {
    titleKey: 'footer.legal',
    items: [
      { labelKey: 'nav.privacy', href: '/privacy' },
      { labelKey: 'nav.terms', href: '/terms' },
      { labelKey: 'nav.contact', href: '/contact' },
    ],
  },
];

export const adminNav: NavSection[] = [
  {
    items: [{ labelKey: 'admin.nav.overview', href: '/admin/dashboard', icon: 'dashboard' }],
  },
  {
    titleKey: 'admin.nav.groups.admissions',
    items: [
      { labelKey: 'admin.nav.students', href: '/admin/students', icon: 'students' },
      { labelKey: 'admin.nav.applications', href: '/admin/applications', icon: 'applications' },
      { labelKey: 'admin.nav.documents', href: '/admin/documents', icon: 'documents' },
      { labelKey: 'admin.nav.letters', href: '/admin/letters', icon: 'letters' },
    ],
  },
  {
    /* Its own group. Payments are not part of the admissions pipeline — that
       is the architectural point of the slice, and the navigation says so
       rather than filing money under the workflow it deliberately left. */
    titleKey: 'admin.nav.groups.finance',
    items: [
      { labelKey: 'admin.nav.payments', href: '/admin/payments', icon: 'payments' },
    ],
  },
  {
    titleKey: 'admin.nav.groups.network',
    items: [
      { labelKey: 'admin.nav.agencies', href: '/admin/agencies', icon: 'agencies' },
      { labelKey: 'admin.nav.programs', href: '/admin/programs', icon: 'programs' },
    ],
  },
  {
    titleKey: 'admin.nav.groups.system',
    items: [{ labelKey: 'admin.nav.settings', href: '/admin/settings', icon: 'settings' }],
  },
];

/**
 * Partner navigation is deliberately shorter than the admin's.
 *
 * Admin is a control centre; a partner has an operational workspace with one
 * job — move their own students through the pipeline. Every item here maps to
 * something a partner can actually do or needs to watch.
 *
 * Absent on purpose: agencies and programs (admin instruments), letters
 * (issuance is admin-only, and a partner reaching a letter would imply an
 * action they do not have), and contracts/commissions, which have no agreed
 * model yet — a nav item pointing at an empty page is a promise.
 */
export const partnerNav: NavSection[] = [
  {
    items: [{ labelKey: 'partner.nav.overview', href: '/partner/dashboard', icon: 'dashboard' }],
  },
  {
    titleKey: 'partner.nav.groups.pipeline',
    items: [
      { labelKey: 'partner.nav.students', href: '/partner/students', icon: 'students' },
      {
        labelKey: 'partner.nav.applications',
        href: '/partner/applications',
        icon: 'applications',
      },
      { labelKey: 'partner.nav.documents', href: '/partner/documents', icon: 'documents' },
    ],
  },
  {
    titleKey: 'partner.nav.groups.resources',
    items: [{ labelKey: 'partner.nav.settings', href: '/partner/settings', icon: 'settings' }],
  },
];
