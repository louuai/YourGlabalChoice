'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { siteConfig } from '@/config/site';
import { routes } from '@/config/routes';
import type { ActionResult } from '@/types';
import { partnerRegistrationSchema } from '../schemas';

/**
 * PARTNER SELF-REGISTRATION
 * =========================
 *
 * An agency fills in the form on /partners, gets an account it can use
 * immediately, and an agency record an admin will review.
 *
 * IT GRANTS NO ACCESS, and that is the load-bearing property. The agency is
 * created `pending`, and `is_active_partner()` — the SECURITY DEFINER helper
 * every partner-facing RLS policy calls — requires `'active'`. So a
 * self-registered partner signing in reads nothing at all: no students, no
 * applications, not even their own agency row. They see the "your registration
 * is under review" notice. An admin turns that into real access from
 * /admin/agencies, and only an admin can.
 *
 * THE ADMIN IS THE VERIFICATION STEP. THERE IS NO CONFIRMATION E-MAIL.
 * ------------------------------------------------------------------
 * The account is created ALREADY CONFIRMED, through the Admin API, which sends
 * nothing. The applicant registers and is signed in on the spot; what they see
 * is the review notice, until an admin activates the agency.
 *
 * WHY THAT IS A DELIBERATE TRADE, NOT A CORNER CUT
 *
 * A confirmation e-mail proves one thing: that the person registering can read
 * that inbox. It is the right control when nobody else checks — which is the
 * case for a student signing up on /register, and that flow is UNCHANGED and
 * still sends one.
 *
 * A partner registration is checked by a human before it is worth anything. An
 * admin reads the agency name, the legal name, the country and the contact
 * details, and decides. A second, weaker, automated check in front of a real
 * one bought nothing here and cost a great deal: it made registration depend on
 * a mail service, and the office hit its rate limit and could not register
 * anybody at all.
 *
 * WHAT IS GIVEN UP, STATED PLAINLY: an address on a pending agency is
 * unverified. Somebody can register using an address that is not theirs. They
 * gain a `pending` row an admin will decline, and they hold that address until
 * it is declined and deleted. No data is exposed by it, because `pending`
 * reads nothing. An admin approving a registration should treat the address as
 * a claim to check, exactly like the company name beside it.
 *
 * THE OLD PATH SURVIVES AS THE FALLBACK. `SUPABASE_SERVICE_ROLE_KEY` is not
 * configured everywhere, and without it no process here can create a confirmed
 * account. That deployment falls back to `signUp()` — a confirmation e-mail,
 * and `register_partner_agency()` finishing the job at first sign-in — which is
 * exactly what this file did before. Degraded, never broken.
 *
 * TWO OUTCOMES, AND THE FORM SAYS WHICH
 *
 *   'ready'         the account exists, is confirmed, and the browser is now
 *                   signed in. The normal path.
 *   'confirmEmail'  the fallback: an address to confirm before signing in.
 */
export type PartnerRegistrationOutcome = {
  status: 'ready' | 'confirmEmail';
  email: string;
};

/** The agency draft, as both the immediate path and the fallback read it. */
type AgencyDraft = {
  name: string;
  legal_name: string;
  country: string;
  contact_email: string;
  contact_phone: string | null;
};

export async function registerPartnerAgency(
  formData: FormData,
): Promise<ActionResult<PartnerRegistrationOutcome>> {
  const parsed = partnerRegistrationSchema.safeParse({
    name: formData.get('name'),
    legalName: formData.get('legalName'),
    country: formData.get('country'),
    contactPhone: formData.get('contactPhone') ?? '',
    fullName: formData.get('fullName'),
    email: formData.get('email'),
    password: formData.get('password'),
    confirmPassword: formData.get('confirmPassword'),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: 'partners.register.errors.invalidInput',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const data = parsed.data;
  const draft: AgencyDraft = {
    name: data.name,
    legal_name: data.legalName,
    country: data.country,
    // The account's own address doubles as the agency contact. Asking for it
    // twice on a signup form gets it typed inconsistently.
    contact_email: data.email,
    contact_phone: data.contactPhone || null,
  };

  const admin = createAdminClient();
  if (!admin) return registerByEmailConfirmation(data, draft);

  /* ---- 1. the account, already confirmed --------------------------------
     `createUser` sends nothing. That is the point: no mail service stands
     between an agency and its registration.                               */
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: data.email,
    password: data.password,
    email_confirm: true,
    // Display fields only. `handle_new_auth_user` reads these and hardcodes
    // role='student' with no agency; the promotion happens in step 2, in the
    // database, and cannot be influenced from here.
    user_metadata: { full_name: data.fullName, phone: data.contactPhone || null },
  });

  if (createError || !created.user) {
    /**
     * One message whatever went wrong, and the real reason in the log.
     *
     * "That address already has an account" is the common case and is exactly
     * what must NOT be said: a public form that confirms which addresses are
     * registered here tells an attacker who has applied to study abroad. The
     * generic copy points at signing in instead, which is the right advice for
     * somebody who genuinely does have an account.
     */
    console.error(
      `[partners/register] createUser failed: status=${createError?.status ?? '?'} code=${createError?.code ?? '?'} ${createError?.message ?? 'no user returned'}`,
    );
    return { ok: false, error: 'partners.register.errors.failed' };
  }

  /* ---- 2. the agency, pending, attached to that account -----------------
     Rolled back completely if it fails. Without an agency the account is a
     `student` with no dossier and no way to become a partner — a dead login
     holding an address nobody can re-register with.                       */
  if (!(await provisionAgency(admin, created.user.id, draft))) {
    await admin.auth.admin.deleteUser(created.user.id);
    return { ok: false, error: 'partners.register.errors.failed' };
  }

  /* ---- 3. sign them in ---------------------------------------------------
     On the REQUEST-SCOPED client, not the admin one, so the session lands in
     the browser's httpOnly cookies exactly as it does on the sign-in form.
     They chose the password thirty seconds ago; making them type it again to
     reach a screen that says "wait for review" is ceremony.

     A failure here is not a failed registration. The account exists and works;
     they can sign in from the form's own link. Reported as `confirmEmail`
     would be a lie, so it stays `ready` and the log carries the reason.     */
  const supabase = await createClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: data.email,
    password: data.password,
  });
  if (signInError) console.error('[partners/register] auto sign-in:', signInError.message);

  return { ok: true, data: { status: 'ready', email: data.email } };
}

/**
 * Creates the pending agency and attaches an account to it.
 *
 * ORDER MATTERS. The agency is inserted first because a profile cannot
 * reference an agency that does not exist — `profiles_role_agency_ck` requires
 * a partner to have one. If the profile update then fails the agency is
 * deleted again, so a failed registration leaves nothing behind.
 *
 * The status and the role are LITERALS here, exactly as in
 * `register_partner_agency()`. Neither is ever read from anything the
 * applicant typed.
 */
async function provisionAgency(
  admin: NonNullable<ReturnType<typeof createAdminClient>>,
  userId: string,
  draft: AgencyDraft,
): Promise<boolean> {
  const { data: agency, error: agencyError } = await admin
    .from('agencies')
    .insert({
      name: draft.name,
      legal_name: draft.legal_name,
      country: draft.country.toUpperCase(),
      contact_email: draft.contact_email,
      contact_phone: draft.contact_phone,
      status: 'pending',
      commission_rate: 0,
    })
    .select('id')
    .single();

  if (agencyError || !agency) {
    console.error('[partners/register] agency insert:', agencyError?.message);
    return false;
  }

  const { error: profileError } = await admin
    .from('profiles')
    .update({ role: 'partner', agency_id: agency.id })
    .eq('id', userId);

  if (profileError) {
    console.error('[partners/register] profile attach:', profileError.message);
    await admin.from('agencies').delete().eq('id', agency.id);
    return false;
  }

  return true;
}

/**
 * THE FALLBACK, for a server with no service-role key.
 *
 * `auth.signUp()` returns no session while Supabase is configured to confirm
 * addresses, so there is no `auth.uid()` to authorise an insert with. The
 * agency draft rides along in the signup metadata and
 * `register_partner_agency()` — which takes no arguments and acts only on
 * `auth.uid()` — consumes it on the applicant's first authenticated request.
 *
 * This is the behaviour the whole file used to have, kept because a deployment
 * without the key must still be able to register an agency. It is worse in the
 * one way that matters: nothing appears in /admin/agencies until the applicant
 * confirms and signs in.
 */
async function registerByEmailConfirmation(
  data: { email: string; password: string; fullName: string; contactPhone?: string },
  draft: AgencyDraft,
): Promise<ActionResult<PartnerRegistrationOutcome>> {
  const supabase = await createClient();

  const { data: signUp, error } = await supabase.auth.signUp({
    email: data.email,
    password: data.password,
    options: {
      data: {
        full_name: data.fullName,
        phone: data.contactPhone || null,
        /**
         * Attacker-controlled, and safe because of what is NOT in it: no role,
         * no status, no agency id. The database function writes 'partner' and
         * 'pending' as literals and always creates a NEW agency, so the worst
         * this can express is the name and country of a company an admin will
         * decline.
         */
        partner_registration: draft,
      },
      emailRedirectTo: `${siteConfig.url}${routes.login}`,
    },
  });

  if (error) {
    console.error(
      `[partners/register] signUp failed: status=${error.status ?? '?'} code=${error.code ?? '?'} ${error.message}`,
    );
    // A rate limit says nothing about who has an account, so it is named. "This
    // address is already registered" does, so it is not.
    const rateLimited = error.status === 429 || (error.code ?? '').includes('rate_limit');
    return {
      ok: false,
      error: rateLimited
        ? 'partners.register.errors.rateLimited'
        : 'partners.register.errors.failed',
    };
  }

  return {
    ok: true,
    data: {
      status: signUp.session ? 'ready' : 'confirmEmail',
      email: data.email,
    },
  };
}
