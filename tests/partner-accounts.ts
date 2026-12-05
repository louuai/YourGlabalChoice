/**
 * PARTNER ACCOUNTS AND AGENCY MEMBERSHIP
 * ======================================
 *
 * Who can sign in for an agency, who decides that, and what a partner can do
 * with the access they are given.
 *
 * THE FOUR CLAIMS THIS SUITE DEFENDS
 *
 *   1. MEMBERSHIP IS THE ROLE/AGENCY PAIR ON `profiles`, and nothing else. No
 *      `is_active` column, no second account model, no separate membership
 *      table. `assign_role()` is the only sanctioned way to move it.
 *
 *   2. AGENCY STATUS GATES EVERYTHING, including the team list. A suspended
 *      agency cannot enumerate its own staff, because `agency_users()` is
 *      gated on `is_active_partner()` like every other partner-facing read.
 *
 *   3. AN ADMIN IS NEVER ATTACHED TO AN AGENCY, in either direction:
 *      `profiles_role_agency_ck` forbids the row, `assign_role` raises, and a
 *      partner never becomes an admin by being assigned to an agency.
 *
 *   4. A PARTNER NEVER SUBMITS `agency_id`. Their scope comes from the session
 *      profile; the settings schema has no field for it and
 *      `profiles_update_self` refuses a row that changes it.
 *
 * WHAT THIS SUITE RUNS AGAINST, STATED PLAINLY. The mock repositories, which
 * reproduce the RLS rules. `assign_role()` and `agency_users()` are SQL and are
 * exercised by `supabase/tests/20_partner_accounts.sql` against a real
 * PostgreSQL instance — a claim about live RLS is that file's to make, not this
 * one's. Where a rule exists only in SQL, this suite reads the migration as
 * text so a later edit that removes a guard fails here too.
 *
 * Run:  npx tsx tests/partner-accounts.ts
 */
import { readFileSync } from 'node:fs';
import { createTranslator } from 'use-intl';
import { locales } from '@/i18n/routing';
import { mockRepositories } from '@/lib/data/mock/repositories';
import { MOCK_AGENCIES, MOCK_PROFILES } from '@/lib/data/mock/fixtures';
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

const admin: RepositoryContext = { role: 'admin', agencyId: null };

const agencyA = MOCK_AGENCIES.find((a) => a.status === 'active')!;
const agencyB = MOCK_AGENCIES.filter((a) => a.status === 'active')[1]!;
const agencyPending = MOCK_AGENCIES.find((a) => a.status !== 'active')!;

const partnerA: RepositoryContext = { role: 'partner', agencyId: agencyA.id };
const partnerB: RepositoryContext = { role: 'partner', agencyId: agencyB.id };
const partnerPending: RepositoryContext = { role: 'partner', agencyId: agencyPending.id };

const adminProfile = MOCK_PROFILES.find((p) => p.role === 'admin')!;
const unattached = MOCK_PROFILES.find((p) => p.role === 'student')!;

async function main() {
  const repos = mockRepositories;

  /* ---- fixtures ---------------------------------------------------------- */
  console.log('\nFixture preconditions');
  check('two active agencies and one that is not', [agencyA.id !== agencyB.id, agencyPending.status !== 'active'], [true, true]);
  check('every agency has at least one member', MOCK_AGENCIES.every((a) => MOCK_PROFILES.some((p) => p.agency_id === a.id)), true);
  check('including the non-active one — so suspension hides a real team', MOCK_PROFILES.some((p) => p.agency_id === agencyPending.id), true);
  check('the admin holds no agency, as the CHECK requires', adminProfile.agency_id, null);
  check('and an unattached account exists to attach', [unattached.role, unattached.agency_id], ['student', null]);

  /* ---- reading a membership list ---------------------------------------- */
  console.log('\nAn admin sees any agency, a partner only their own');
  const teamA = await repos.partners.users(admin, agencyA.id);
  check(
    'the admin gets the whole team',
    teamA.map((u) => u.id).sort(),
    MOCK_PROFILES.filter((p) => p.agency_id === agencyA.id).map((p) => p.id).sort(),
  );
  check(
    'a partner sees their own team',
    (await repos.partners.users(partnerA, agencyA.id)).length,
    teamA.length,
  );
  // An empty list, not an error: a status code that distinguished "not allowed"
  // from "no members" would make a rival agency's staffing inferable.
  check("a partner sees nothing of another agency's team", await repos.partners.users(partnerA, agencyB.id), []);
  check('and cannot count it either', (await repos.partners.users(partnerB, agencyA.id)).length, 0);

  console.log('\nA suspended agency cannot even list itself');
  check(
    'its own team is hidden',
    await repos.partners.users(partnerPending, agencyPending.id),
    [],
  );
  check('though the team exists', (await repos.partners.users(admin, agencyPending.id)).length > 0, true);

  console.log('\nNothing credential-shaped reaches the view model');
  const projected = Object.keys(teamA[0]!);
  check(
    'no password, token, hash or agency id on the projection',
    projected.filter((key) => /password|token|hash|secret|agency/i.test(key)),
    [],
  );
  check(
    'and the shape is exactly what the screen renders',
    projected.sort(),
    ['createdAt', 'email', 'fullName', 'id', 'lastSignInAt', 'phone', 'role'],
  );
  check(
    'the never-signed-in case is representable',
    teamA.some((u) => u.lastSignInAt === null),
    true,
  );

  /* ---- looking somebody up ---------------------------------------------- */
  console.log('\nResolving an email is admin-only');
  const found = await repos.partners.lookupUserByEmail(admin, unattached.email);
  check('an admin resolves an address', found?.id, unattached.id);
  check('and sees where it currently sits', found?.agencyId, null);
  check('case and whitespace do not matter', (await repos.partners.lookupUserByEmail(admin, `  ${unattached.email.toUpperCase()} `))?.id, unattached.id);
  check('an unknown address resolves to null, not an error', await repos.partners.lookupUserByEmail(admin, 'nobody@example.test'), null);
  check('a partner cannot resolve anything', await repos.partners.lookupUserByEmail(partnerA, unattached.email), null);
  check('not even their own colleague', await repos.partners.lookupUserByEmail(partnerA, MOCK_PROFILES.find((p) => p.agency_id === agencyA.id)!.email), null);

  /* ---- attaching --------------------------------------------------------- */
  console.log('\nAttaching an account to an agency');
  check('a partner cannot attach anybody', (await repos.partners.attachUser(partnerA, unattached.id, agencyA.id)).error, 'forbidden');
  check('and cannot attach to their own agency either', (await repos.partners.attachUser(partnerA, unattached.id, agencyA.id)).ok, false);
  check('an unknown agency is refused', (await repos.partners.attachUser(admin, unattached.id, 'no-such-agency')).error, 'agencyNotFound');
  check('an unknown account is refused', (await repos.partners.attachUser(admin, 'no-such-user', agencyA.id)).error, 'userNotFound');

  /**
   * THE REQUIREMENT "partner users must never gain admin privileges through
   * agency assignment", asserted in the direction that can actually happen:
   * an admin account being pulled INTO an agency. `profiles_role_agency_ck`
   * forbids the row and `assign_role` raises `check_violation`.
   */
  check('an administrator cannot be attached to an agency', (await repos.partners.attachUser(admin, adminProfile.id, agencyA.id)).error, 'cannotAttachAdmin');
  check('and the admin is untouched by the attempt', [adminProfile.role, adminProfile.agency_id], ['admin', null]);

  const attached = await repos.partners.attachUser(admin, unattached.id, agencyA.id);
  check('an admin can attach an unattached account', attached.ok, true);
  check('it becomes a partner of that agency', [unattached.role, unattached.agency_id], ['partner', agencyA.id]);
  check('and appears in the team list', (await repos.partners.users(admin, agencyA.id)).some((u) => u.id === unattached.id), true);
  check('attaching again is refused rather than silently succeeding', (await repos.partners.attachUser(admin, unattached.id, agencyA.id)).error, 'alreadyMember');

  console.log('\nReassigning moves, it does not duplicate');
  check('an admin can move somebody to another agency', (await repos.partners.attachUser(admin, unattached.id, agencyB.id)).ok, true);
  check('they are gone from the first', (await repos.partners.users(admin, agencyA.id)).some((u) => u.id === unattached.id), false);
  check('and present in the second', (await repos.partners.users(admin, agencyB.id)).some((u) => u.id === unattached.id), true);

  /* ---- detaching --------------------------------------------------------- */
  console.log('\nRemoving access keeps the account');
  check('a partner cannot detach anybody', (await repos.partners.detachUser(partnerB, unattached.id)).error, 'forbidden');
  check('an admin can', (await repos.partners.detachUser(admin, unattached.id)).ok, true);
  check('the account survives, back to an ordinary signup', [unattached.role, unattached.agency_id], ['student', null]);
  check('it still exists and is findable', (await repos.partners.lookupUserByEmail(admin, unattached.email))?.id, unattached.id);
  check('detaching a non-partner is refused', (await repos.partners.detachUser(admin, unattached.id)).error, 'notAPartner');
  check('and it is gone from every team list', MOCK_AGENCIES.every(async (a) => !(await repos.partners.users(admin, a.id)).some((u) => u.id === unattached.id)), true);

  /* ---- what a partner may never reach ------------------------------------ */
  console.log('\nA partner reaches no admin surface');
  check('cannot list the agency catalogue', (await repos.partners.list(partnerA, { pageSize: 100 })).total, 0);
  check('cannot read another agency', await repos.partners.getById(partnerA, agencyB.id), null);
  check('cannot read commission — not even their own', await repos.partners.commissionRate(partnerA, agencyA.id), null);
  check('cannot create an agency', (await repos.partners.create(partnerA, {
    name: 'Rogue', legalName: 'Rogue Ltd', country: 'TN',
    contactEmail: null, contactPhone: null, commissionRate: 0.5, contractSignedAt: null,
  })).error, 'forbidden');
  check('cannot edit one', (await repos.partners.update(partnerA, agencyA.id, {
    name: 'Renamed', legalName: 'Renamed Ltd', country: 'MA',
    contactEmail: null, contactPhone: null, commissionRate: 0.99, contractSignedAt: null,
  })).error, 'forbidden');
  check('cannot change any agency status', (await repos.partners.setStatus(partnerA, agencyA.id, 'suspended')).error, 'forbidden');
  check('and cannot approve documents', (await repos.documents.review(partnerA, 'any-id', { status: 'approved' }, 'x')).ok, false);

  /* ---- the partner never submits agency_id ------------------------------- */
  //
  // Asserted on the SCHEMAS, because that is where the property lives: there is
  // no field to put it in. The database refuses it too — `profiles_update_self`
  // pins role and agency in its WITH CHECK — and the SQL section below reads
  // that policy as text.
  //
  console.log('\nA partner has nowhere to submit an agency or a role');
  const registration = partnerRegistrationSchema.safeParse({
    name: 'Rogue Agency', legalName: 'Rogue Agency Ltd', country: 'MA', contactPhone: '',
    fullName: 'A Person', email: 'a@b.test',
    password: 'Correct-horse-42', confirmPassword: 'Correct-horse-42',
    agencyId: agencyB.id, role: 'admin', status: 'active',
  });
  check(
    'the registration schema strips agencyId, role and status',
    registration.success
      ? Object.keys(registration.data).filter((k) => ['agencyId', 'role', 'status'].includes(k))
      : null,
    [],
  );

  const profileActions = readFileSync('src/features/agencies/server/profile-actions.ts', 'utf8');
  check(
    'the self-update action reads only fullName and phone from the form',
    [...profileActions.matchAll(/formData\.get\('([a-zA-Z]+)'\)/g)].map((m) => m[1]).sort(),
    ['fullName', 'phone'],
  );
  check(
    'and writes only those two columns',
    /\.update\(\{\s*full_name:[^}]*phone:[^}]*\}\)/s.test(profileActions) &&
      !/role:/.test(profileActions) &&
      !/agency_id:/.test(profileActions),
    true,
  );

  /* ---- the SQL guards ---------------------------------------------------- */
  console.log('\nThe database keeps the rules the mock reproduces');
  const sql = readFileSync('supabase/migrations/20261701000000_agency_users.sql', 'utf8');

  check('agency_users refuses anyone but an admin or an active partner', /public\.is_admin\(\)\s*\n?\s*or \(public\.is_active_partner\(\) and p_agency_id = public\.current_agency_id\(\)\)/.test(sql), true);
  check('it compares the requested agency against the session, never trusts it', sql.includes('p_agency_id = public.current_agency_id()'), true);
  check('lookup_user_by_email is admin-only', /if not public\.is_admin\(\) then\s*\n\s*return;/.test(sql), true);
  check('assign_role still refuses a non-admin', sql.includes('only an administrator may assign roles'), true);
  check('still refuses a partner without an agency', sql.includes('a partner must be attached to an agency'), true);
  check('still refuses an admin with one', sql.includes('an administrator must not be attached to an agency'), true);
  check('and now names a missing agency and account explicitly', [sql.includes("raise exception 'no such agency'"), sql.includes("raise exception 'no such account'")], [true, true]);
  check('every function pins its search_path', (sql.match(/set search_path = public, pg_temp/g) ?? []).length, 3);
  check('and anon can call none of them', (sql.match(/revoke all on function/g) ?? []).length, 2);
  // The RETURNS TABLE declarations, not the prose: the comments mention
  // commission precisely to say it is excluded, so grepping the whole file
  // would fail on its own documentation.
  const returnsBlocks = [...sql.matchAll(/returns table \(([\s\S]*?)\)\s*\n\s*language/g)]
    .map((match) => match[1]!);
  check('two functions return a table', returnsBlocks.length, 2);
  check(
    'and neither returns commission, a password or a token',
    returnsBlocks.filter((block) => /commission|password|token|secret/i.test(block)),
    [],
  );

  const rls = readFileSync('supabase/migrations/20260101000300_rls.sql', 'utf8');
  check(
    'profiles_update_self still pins role and agency in its WITH CHECK',
    /and role = public\.current_role_name\(\)\s*\n\s*and agency_id is not distinct from public\.current_agency_id\(\)/.test(rls),
    true,
  );
  check('and there is still no INSERT policy on profiles', /create policy profiles_insert/.test(rls), false);

  /* ---- i18n -------------------------------------------------------------- */
  console.log('\nNo raw key reaches the membership or settings screens');

  const USER_KEYS = [
    'sectionTitle', 'sectionTitlePartner', 'createCta', 'createTitle', 'createNotice',
    'unnamed', 'neverSignedIn', 'remove', 'removeTitle', 'removeKeepsNotice',
    'removeCta', 'emptyTitle', 'emptyBody', 'emptyBodyPartner',
    ...['person', 'added', 'lastSignIn', 'actions'].map((k) => `columns.${k}`),
    ...['fullName', 'email', 'emailCreateHint', 'password', 'confirmPassword', 'passwordHint']
      .map((k) => `fields.${k}`),
    // Every error the create-and-attach path can surface. `cannotAttachAdmin`
    // stays because `assign_role()` can still raise it, even though the
    // account this action attaches was created as a student one line earlier.
    ...['invalidInput', 'forbidden', 'userNotFound', 'agencyNotFound',
      'cannotAttachAdmin', 'alreadyMember', 'notAPartner', 'cannotDetachSelf',
      'accountsNotConfigured', 'emailTaken', 'createFailed', 'unknown']
      .map((k) => `errors.${k}`),
  ];

  const SETTINGS_KEYS = [
    'title', 'subtitle', 'save', 'saved', 'agencyReadOnly', 'agencyUnavailable',
    'sections.profile', 'sections.agency',
    ...['fullName', 'phone', 'email', 'emailHint'].map((k) => `fields.${k}`),
    ...['invalidInput', 'failed', 'mockMode'].map((k) => `errors.${k}`),
  ];

  for (const locale of locales) {
    const messages = JSON.parse(readFileSync(`messages/${locale}.json`, 'utf8'));
    const missing: string[] = [];
    const users = createTranslator({
      locale, messages, namespace: 'admin.agencies.users',
      onError: (error) => missing.push(String(error.message ?? error)),
    });
    const settings = createTranslator({
      locale, messages, namespace: 'partner.settings',
      onError: (error) => missing.push(String(error.message ?? error)),
    });

    const rendered = [
      ...USER_KEYS.map((key) => users(key)),
      ...SETTINGS_KEYS.map((key) => settings(key)),
      users('createBody', { agency: 'Atlas' }),
      users('removeDescription', { person: 'Yasmine Alami' }),
    ];

    check(`${locale}: no missing message`, missing, []);
    check(
      `${locale}: no raw key reaches the output`,
      rendered.filter((value) => /^(admin\.|partner\.)/.test(value)),
      [],
    );
    // The dialog's own sentence must name the agency the account is being
    // created for. An admin managing several cannot evaluate "this account can
    // sign in" without knowing which agency it signs in for.
    check(
      `${locale}: the create dialog names the agency`,
      users('createBody', { agency: 'Atlas' }).includes('Atlas'),
      true,
    );
    // The password notice is the one piece of copy that must never quietly go
    // missing: it is what tells an admin they now know somebody's password.
    check(
      `${locale}: the password notice is real copy`,
      users('createNotice').length > 40,
      true,
    );
  }

  console.log(`\n  passed=${pass} failed=${fail}`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
