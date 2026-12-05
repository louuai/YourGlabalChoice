/**
 * PARTNER SELF-REGISTRATION
 * =========================
 *
 * An agency fills in the form on /partners and gets an account. The whole
 * feature rests on one claim, and this suite exists to keep that claim true:
 *
 *     REGISTERING GRANTS NO ACCESS.
 *
 * The agency is created `pending`, and `is_active_partner()` — the helper every
 * partner-facing RLS policy calls — requires `'active'`. So a self-registered
 * partner reads nothing at all until an admin activates them.
 *
 * WHAT IS AND IS NOT TESTED HERE, STATED PLAINLY
 *
 * The registration path itself is a database function plus a Supabase auth
 * call. Neither runs in this process, and neither has a mock implementation —
 * `register_partner_agency()` is deliberately in SQL precisely so it cannot be
 * bypassed by application code. So this suite verifies:
 *
 *   1. THE SHAPE OF THE INPUT — that the schema refuses everything an attacker
 *      would want to smuggle in, and accepts what a real agency would type.
 *   2. THE CONSEQUENCE — that an account attached to a non-active agency reads
 *      nothing, exercised against the mock repositories, which reproduce the
 *      RLS rules.
 *   3. THE SQL ITSELF, read as text: that the role and status are literals and
 *      not parameters, that the function takes no arguments, and that the
 *      signup trigger is still untouched. Crude, and it catches the one
 *      regression that would actually matter.
 *
 * What it does NOT verify is that the function behaves this way in a live
 * Postgres. That needs `supabase/tests/`, and the report says so rather than
 * claiming otherwise.
 *
 * Run:  npx tsx tests/partner-registration.ts
 */
import { readFileSync, readdirSync } from 'node:fs';
import { createTranslator } from 'use-intl';
import { locales } from '@/i18n/routing';
import { mockRepositories } from '@/lib/data/mock/repositories';
import { MOCK_AGENCIES } from '@/lib/data/mock/fixtures';
import { partnerRegistrationSchema } from '@/features/agencies/schemas';
import type { RepositoryContext } from '@/lib/data/types';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  if (JSON.stringify(got) === JSON.stringify(want)) {
    pass += 1;
    console.log(`  PASS  ${name}`);
  } else {
    fail += 1;
    console.log(
      `  FAIL  ${name}\n        got  ${JSON.stringify(got)}\n        want ${JSON.stringify(want)}`,
    );
  }
}

const VALID = {
  name: 'Atlas Study Group',
  legalName: 'Atlas Study Group SARL',
  country: 'MA',
  contactPhone: '',
  fullName: 'Yasmine Alami',
  email: 'yasmine@atlas.example.test',
  password: 'Correct-horse-42',
  confirmPassword: 'Correct-horse-42',
};

async function main() {
  const repos = mockRepositories;

  /* ---- the input shape --------------------------------------------------- */
  console.log('\nA real agency can register');
  check('the valid form parses', partnerRegistrationSchema.safeParse(VALID).success, true);
  check(
    'the phone is optional',
    partnerRegistrationSchema.safeParse({ ...VALID, contactPhone: '' }).success,
    true,
  );

  console.log('\nThe form refuses what it should');
  check(
    'mismatched passwords',
    partnerRegistrationSchema.safeParse({ ...VALID, confirmPassword: 'something-else' }).success,
    false,
  );
  check(
    'a country that is not two letters',
    partnerRegistrationSchema.safeParse({ ...VALID, country: 'Morocco' }).success,
    false,
  );
  check(
    'an empty agency name',
    partnerRegistrationSchema.safeParse({ ...VALID, name: '' }).success,
    false,
  );
  check(
    'a malformed email',
    partnerRegistrationSchema.safeParse({ ...VALID, email: 'not-an-address' }).success,
    false,
  );

  /**
   * THE ASSERTION THAT MATTERS MOST ON THIS SCHEMA.
   *
   * Anything an applicant could use to grant themselves access must be absent
   * from the parsed output, not merely ignored downstream. Zod strips unknown
   * keys, so a request carrying `status: 'active'` produces an object that
   * simply does not contain it — the action cannot forward what it never got.
   */
  console.log('\nNothing that decides access can be submitted');
  const smuggled = partnerRegistrationSchema.safeParse({
    ...VALID,
    status: 'active',
    role: 'admin',
    agencyId: MOCK_AGENCIES[0]!.id,
    commissionRate: 0.5,
  });
  check('the request still parses', smuggled.success, true);
  check(
    'but none of the privileged fields survive',
    smuggled.success
      ? Object.keys(smuggled.data).filter((key) =>
          ['status', 'role', 'agencyId', 'commissionRate'].includes(key),
        )
      : null,
    [],
  );

  /* ---- the consequence --------------------------------------------------- */
  //
  // A self-registered agency is `pending`. This is what that means in practice,
  // exercised through the same repositories every screen uses.
  //
  console.log('\nA pending agency reads nothing');
  const pendingAgency = MOCK_AGENCIES.find((a) => a.status !== 'active')!;
  const freshPartner: RepositoryContext = { role: 'partner', agencyId: pendingAgency.id };

  check('no students', (await repos.students.list(freshPartner, { pageSize: 100 })).total, 0);
  check(
    'no applications',
    (await repos.applications.list(freshPartner, { pageSize: 100 })).total,
    0,
  );
  check('no documents', (await repos.documents.list(freshPartner, { pageSize: 100 })).total, 0);
  check('not even its own agency row', await repos.partners.getById(freshPartner, pendingAgency.id), null);
  check('and no other agency', (await repos.partners.listAgencies(freshPartner)).length, 0);

  console.log('\nActivation is what opens it, and only an admin can');
  check(
    'a fresh partner cannot activate itself',
    (await repos.partners.setStatus(freshPartner, pendingAgency.id, 'active')).error,
    'forbidden',
  );

  /* ---- the SQL ----------------------------------------------------------- */
  //
  // Read as text. Crude, and it catches the regression that would matter: a
  // later edit turning a literal into a parameter.
  //
  console.log('\nThe database function cannot be talked into anything');
  const sql = readFileSync(
    'supabase/migrations/20261601000000_partner_self_registration.sql',
    'utf8',
  );

  check(
    'it takes no arguments, so it can only act on auth.uid()',
    /create or replace function public\.register_partner_agency\(\)/.test(sql),
    true,
  );
  check('it derives identity from auth.uid()', sql.includes('auth.uid()'), true);
  check(
    'the new agency is a pending literal, not a parameter',
    /'pending',/.test(sql) && !/v_draft ->> 'status'/.test(sql),
    true,
  );
  check(
    "the role is the literal 'partner', not read from the draft",
    /set\s+role\s+=\s+'partner'/.test(sql) && !/v_draft ->> 'role'/.test(sql),
    true,
  );
  check(
    'it refuses an account that already belongs to an agency',
    sql.includes('v_profile.agency_id is not null'),
    true,
  );
  check(
    'it refuses an account that is not a plain student',
    sql.includes("v_profile.role <> 'student'"),
    true,
  );
  check('search_path is pinned', sql.includes('set search_path = public, pg_temp'), true);
  check('anon cannot call it', /revoke all on function public\.register_partner_agency\(\) from public/.test(sql), true);
  check(
    'and the draft is consumed so it cannot be replayed',
    sql.includes("raw_user_meta_data - 'partner_registration'"),
    true,
  );

  console.log('\nThe signup trigger is still untouched');
  const integrity = readFileSync('supabase/migrations/20260101000200_integrity.sql', 'utf8');
  check(
    "handle_new_auth_user still hardcodes role='student'",
    /'student',\s+-- hardcoded\. never read from metadata\./.test(integrity),
    true,
  );
  check(
    'and still assigns no agency',
    integrity.includes('null         -- likewise: an agency is assigned by an admin, never claimed.'),
    true,
  );

  console.log('\nThe status accessor leaks nothing');
  check(
    'my_agency_status takes no arguments either',
    /create or replace function public\.my_agency_status\(\)/.test(sql),
    true,
  );
  check(
    'and returns only the name and status',
    /returns table \(agency_name text, agency_status public\.agency_status\)/.test(sql),
    true,
  );
  for (const forbidden of ['commission_rate', 'contact_email', 'contact_phone']) {
    check(
      `it never selects ${forbidden}`,
      sql.slice(sql.indexOf('my_agency_status')).includes(forbidden),
      false,
    );
  }

  /* ---- i18n -------------------------------------------------------------- */
  console.log('\nNo raw key reaches the registration form');

  const KEYS = [
    'agencyHeading', 'accountHeading', 'submit', 'reviewHint', 'alreadyRegistered',
    ...['name', 'legalName', 'legalNameHint', 'country', 'countryHint', 'phone',
      'fullName', 'email', 'emailHint', 'password', 'confirmPassword']
      .map((k) => `fields.${k}`),
    'done.reviewNotice', 'done.signIn',
    'done.ready.title', 'done.confirmEmail.title',
    'errors.invalidInput', 'errors.failed',
  ];

  for (const locale of locales) {
    const messages = JSON.parse(readFileSync(`messages/${locale}.json`, 'utf8'));
    const missing: string[] = [];
    const translate = createTranslator({
      locale,
      messages,
      namespace: 'partners.register',
      onError: (error) => missing.push(String(error.message ?? error)),
    });
    const access = createTranslator({
      locale,
      messages,
      namespace: 'partner.access',
      onError: (error) => missing.push(String(error.message ?? error)),
    });

    const rendered = [
      ...KEYS.map((key) => translate(key)),
      // The success states name the address the confirmation went to; a locale
      // that dropped the placeholder would tell somebody to check "your inbox"
      // without saying which one.
      translate('done.ready.body', { email: 'a@b.test' }),
      translate('done.confirmEmail.body', { email: 'a@b.test' }),
      access('pending.title'),
      access('suspended.title'),
      access('pending.body', { agency: 'Atlas Study Group' }),
      access('suspended.body', { agency: 'Atlas Study Group' }),
    ];

    check(`${locale}: no missing message`, missing, []);
    check(
      `${locale}: no raw key reaches the output`,
      rendered.filter((value) => /^partners?\./.test(value)),
      [],
    );
    check(
      `${locale}: the confirmation names the address`,
      translate('done.confirmEmail.body', { email: 'a@b.test' }).includes('a@b.test'),
      true,
    );
    check(
      `${locale}: the access notice names the agency`,
      access('pending.body', { agency: 'Atlas Study Group' }).includes('Atlas Study Group'),
      true,
    );
  }

  /* ======================================================================
     THE REGISTRATION COMPLETES AT SIGNUP, NOT AT THE APPLICANT'S FIRST LOGIN
     ======================================================================

     The office registered an agency, received the confirmation mail, and found
     NOTHING in /admin/agencies. Nothing was broken: the agency was only created
     on the applicant's first authenticated request, so until they signed in
     there was no registration to review — and the one place that would have
     said so swallowed its errors on purpose.

     Read as text, like the SQL above, because neither Supabase Auth nor the
     service-role client runs in this process. Crude, and it catches the one
     regression that would actually matter: the provisioning being deferred
     again.                                                                 */
  console.log('\nThe agency exists as soon as the form is submitted');

  const action = readFileSync('src/features/agencies/server/registration-actions.ts', 'utf8');
  const code = stripComments(action);

  check('signup provisions the agency in the same call', code.includes('await provisionAgency('), true);
  check('the status is a literal, never read from the draft', /status:\s*'pending'/.test(code), true);
  check('and so is the role', /role:\s*'partner'/.test(code), true);
  check(
    'a failed attach deletes the agency rather than orphaning it',
    /profileError[\s\S]{0,400}from\('agencies'\)\s*\.delete\(\)/.test(code),
    true,
  );
  check(
    'the deferred path survives as the fallback for an unconfigured server',
    stripComments(readFileSync('src/features/auth/server/actions.ts', 'utf8'))
      .includes("supabase.rpc('register_partner_agency')"),
    true,
  );

  /* ======================================================================
     THE ADMIN IS THE VERIFICATION STEP — THERE IS NO CONFIRMATION E-MAIL
     ======================================================================

     The office could not register anybody: Supabase's built-in mail service
     refused a second confirmation within the hour, so a flow that depended on
     one stopped dead. The e-mail was the weaker of the two checks anyway — an
     admin reads every partner registration before it is worth anything — so it
     is the one that went.

     WHAT MUST STAY TRUE, and is asserted here rather than trusted:
       · the account is created CONFIRMED, so nothing is ever sent;
       · registering still grants nothing — `pending` is a literal, and it is
         an admin who changes it;
       · a half-made registration is rolled back rather than left holding an
         address nobody can re-register with.                              */
  console.log('\nRegistration completes without a confirmation e-mail');

  check(
    'the account is minted through the Admin API',
    code.includes('admin.auth.admin.createUser('),
    true,
  );
  check('and is already confirmed, so no mail is sent', code.includes('email_confirm: true'), true);
  check(
    'the applicant is signed in on the request client, not the admin one',
    /const supabase = await createClient\(\);[\s\S]{0,200}supabase\.auth\.signInWithPassword/.test(code),
    true,
  );
  check(
    'a failed provisioning deletes the account it just created',
    /provisionAgency\([\s\S]{0,120}deleteUser\(/.test(code),
    true,
  );
  check(
    'the public form still refuses to say an address is taken',
    /createError[\s\S]{0,600}errors\.failed/.test(code),
    true,
  );

  /* ---- and the student path is deliberately untouched ------------------
     A student signing up on /register is checked by nobody, so the e-mail is
     the only thing standing between an account and an address its owner never
     claimed. It stays.                                                    */
  check(
    'student registration still confirms the address by e-mail',
    stripComments(readFileSync('src/features/auth/server/actions.ts', 'utf8'))
      .includes('supabase.auth.signUp('),
    true,
  );

  /* ---- the admin has to be able to SEE the queue ----------------------- */
  const agenciesPage = stripComments(
    readFileSync('src/app/[locale]/admin/agencies/page.tsx', 'utf8'),
  );
  check(
    'the agencies screen counts what is waiting for review',
    /status: 'pending'[\s\S]{0,120}pageSize: 1/.test(agenciesPage),
    true,
  );
  check(
    'and only says so when there is something to do',
    agenciesPage.includes('pendingCount > 0'),
    true,
  );

  /* ======================================================================
     THE SECRET KEY CANNOT REACH A CLIENT COMPONENT
     ====================================================================== */
  console.log('\nThe service-role client is server-only');

  const adminModule = readFileSync('src/lib/supabase/admin.ts', 'utf8');
  check("it declares 'server-only'", adminModule.includes("import 'server-only'"), true);
  check(
    'and reads the key inside the function, not at module scope',
    /export function createAdminClient[\s\S]{0,200}process\.env\.SUPABASE_SERVICE_ROLE_KEY/.test(
      adminModule,
    ),
    true,
  );
  check(
    'no client component imports it',
    ['src/features/agencies/components', 'src/features/auth/components']
      .flatMap((dir) => readdirSync(dir).map((f) => readFileSync(`${dir}/${f}`, 'utf8')))
      .some((source) => source.includes('supabase/admin')),
    false,
  );

  /* ======================================================================
     A REJECTED FORM KEEPS WHAT WAS TYPED
     ======================================================================

     React resets an uncontrolled form once a function passed to `action` has
     run, so every rejected submission emptied every field — including the ones
     that were right. Asserted at the source, because the behaviour belongs to
     React rather than to anything this codebase can call.                   */
  console.log('\nA rejected form is corrected, not retyped');

  const FORMS = [
    'src/features/auth/components/sign-in-form.tsx',
    'src/features/auth/components/sign-up-form.tsx',
    'src/features/auth/components/reset-password-form.tsx',
    'src/features/auth/components/forgot-password-form.tsx',
    'src/features/agencies/components/partner-registration-form.tsx',
    'src/features/agencies/components/agency-create-user-dialog.tsx',
  ];
  for (const file of FORMS) {
    const source = stripComments(readFileSync(file, 'utf8'));
    const name = file.split('/').pop();
    check(`${name} submits through onSubmit`, /<form\s+onSubmit=/.test(source), true);
    check(`${name} never hands the form to action=`, /<form\s+action=/.test(source), false);
  }

  /* ---- and the invalid field is the one marked ---------------------- */
  for (const file of FORMS.filter((f) => !f.includes('forgot-password'))) {
    const source = stripComments(readFileSync(file, 'utf8'));
    const name = file.split('/').pop();
    check(`${name} marks the field it rejected`, source.includes('aria-invalid'), true);
  }

  /* ======================================================================
     EVERY PASSWORD CAN BE READ BACK
     ====================================================================== */
  console.log('\nEvery password field has a reveal control');

  for (const file of FORMS.filter((f) => !f.includes('forgot-password'))) {
    const source = stripComments(readFileSync(file, 'utf8'));
    const name = file.split('/').pop();
    check(`${name} uses PasswordInput`, source.includes('PasswordInput'), true);
    /**
     * No password may be rendered by a bare `<Input type="password">`, which
     * is what every one of these used before and what a new field would
     * default to.
     *
     * The partner form is the exception that proves it: it routes all eight
     * fields through one `Field`, which SWITCHES on `type === 'password'` and
     * renders `PasswordInput`. So `type="password"` appearing there is the
     * mapping, not a raw control — and the mapping itself is asserted.
     */
    const routesThroughField = source.includes("type === 'password' ? PasswordInput : Input");
    check(
      `${name} renders no bare password input`,
      routesThroughField || !source.includes('type="password"'),
      true,
    );
  }

  const reveal = readFileSync('src/components/ui/password-input.tsx', 'utf8');
  check(
    'the toggle flips the type and stores nothing',
    /type=\{visible \? 'text' : 'password'\}/.test(reveal),
    true,
  );
  // A revealed password must not survive a navigation.
  check('and starts hidden on every mount', reveal.includes('useState(false)'), true);
  // RTL: the eye sits at the END of the field, which is the left in Arabic.
  check('the control is positioned logically', reveal.includes('end-0'), true);
  check('with no physical-direction utility', /\b(right-0|pr-11|ml-|mr-)/.test(reveal), false);

  /* ======================================================================
     THE ADMIN CREATES THE ACCOUNT, AND CLEANS UP AFTER A HALF-FAILURE
     ====================================================================== */
  console.log('\nAn admin creates a partner account outright');

  const userActions = stripComments(
    readFileSync('src/features/agencies/server/user-actions.ts', 'utf8'),
  );
  check('the lookup-and-attach pair is gone', /export async function (lookupUser|attachAgencyUser)\b/.test(userActions), false);
  check('creating is admin-gated', /createAgencyUser[\s\S]{0,200}requireRole\('admin'\)/.test(userActions), true);
  check('the address is confirmed, so the account is usable at once', userActions.includes('email_confirm: true'), true);
  check(
    'the role still goes through assign_role, not the service key',
    userActions.includes('repos.partners.attachUser('),
    true,
  );
  check(
    'a failed attach deletes the account it just created',
    /!attached\.ok[\s\S]{0,200}deleteUser\(/.test(userActions),
    true,
  );
  check(
    'an unconfigured server says so instead of failing',
    userActions.includes('accountsNotConfigured'),
    true,
  );

  /* ======================================================================
     A CORRECT PASSWORD NO LONGER READS AS A WRONG ONE
     ====================================================================== */
  console.log('\nSign-in reports what actually failed');

  const authActions = stripComments(readFileSync('src/features/auth/server/actions.ts', 'utf8'));
  check(
    'a missing profile is not reported as bad credentials',
    /if \(!user\) \{[\s\S]{0,300}auth\.errors\.profileMissing/.test(authActions),
    true,
  );
  check(
    'and the rejected-credentials case stays deliberately vague',
    authActions.includes('GENERIC_CREDENTIALS_ERROR'),
    true,
  );
  check(
    'the form renders the error it was given',
    stripComments(readFileSync('src/features/auth/components/sign-in-form.tsx', 'utf8'))
      .includes("t(error.replace(/^auth\\./, ''))"),
    true,
  );

  console.log(`\n  passed=${pass} failed=${fail}`);
  process.exit(fail === 0 ? 0 : 1);
}

/** Comments describe the intent; the assertions are about the code. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
