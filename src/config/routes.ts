/** Single source of truth for pathnames + who may reach them. */
export const routes = {
  home: '/',
  about: '/about',
  programs: '/programs',
  admissions: '/admissions',
  partners: '/partners',
  /**
   * The European-recognition guide. A public page of its own rather than a
   * section of /about: it is the single question every applicant asks first,
   * and it has to be linkable on its own.
   */
  recognition: '/recognition',
  contact: '/contact',
  verify: '/verify',
  apply: '/apply',
  login: '/login',
  register: '/register',
  forgotPassword: '/forgot-password',
  resetPassword: '/reset-password',
  admin: {
    root: '/admin',
    dashboard: '/admin/dashboard',
    students: '/admin/students',
    applications: '/admin/applications',
    documents: '/admin/documents',
    letters: '/admin/letters',
    payments: '/admin/payments',
    agencies: '/admin/agencies',
    programs: '/admin/programs',
    settings: '/admin/settings',
  },
  partner: {
    root: '/partner',
    dashboard: '/partner/dashboard',
    students: '/partner/students',
    /**
     * The agency's own intake form. A LITERAL segment, so it never collides
     * with `/partner/students/[id]`: Next resolves a static segment before a
     * dynamic sibling, and no student id can be the string "new".
     */
    newStudent: '/partner/students/new',
    applications: '/partner/applications',
    documents: '/partner/documents',
    settings: '/partner/settings',
  },
} as const;

/** Locale-stripped prefixes that require an authenticated session. */
export const protectedPrefixes = ['/admin', '/partner'] as const;

/** Prefixes an authenticated user should be redirected away from. */
export const authOnlyPrefixes = ['/login', '/register', '/forgot-password'] as const;

/**
 * Which roles may enter which section. Middleware and the server-side guards
 * both read this, so the rule lives in one place.
 */
export const routeRoles = {
  '/admin': ['admin'],
  '/partner': ['partner'],
} as const satisfies Record<string, readonly ('admin' | 'partner' | 'student')[]>;

export const roleHomepage = {
  admin: routes.admin.root,
  staff: routes.admin.root,
  partner: routes.partner.root,
  student: routes.home,
} as const;
