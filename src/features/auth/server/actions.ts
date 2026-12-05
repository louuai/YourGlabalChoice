'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getSessionUser, getSessionUserFresh } from '@/lib/supabase/queries';
import { homepageForRole } from '@/lib/auth/guards';
import { routes } from '@/config/routes';
import { siteConfig } from '@/config/site';
import {
  forgotPasswordSchema,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
} from '../schemas';
import type { ActionResult } from '@/types';

/**
 * AUTH SERVER ACTIONS
 *
 * Every action re-validates its input with Zod on the server. Client-side
 * validation is a courtesy to the user; it is not a control, because the
 * request can be made without ever loading the form.
 *
 * Failures are returned as typed results rather than thrown, so forms can
 * render them — except sign-out and post-sign-in navigation, which redirect.
 */

/** Errors are deliberately vague. See the comment in signIn. */
const GENERIC_CREDENTIALS_ERROR = 'auth.errors.invalidCredentials';

export async function signIn(formData: FormData): Promise<ActionResult<{ next: string }>> {
  const parsed = signInSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  });

  if (!parsed.success) {
    return { ok: false, error: 'auth.errors.invalidInput', fieldErrors: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  // One message for "no such account" and "wrong password" alike. Telling the
  // two apart turns the sign-in form into an account-enumeration oracle:
  // an attacker could confirm which email addresses have accounts here, which
  // for an admissions platform leaks who has applied.
  //
  // VAGUE TO THE VISITOR, NOT TO THE OPERATOR. The reason is logged, because
  // the two failures an operator actually has to tell apart — a wrong password
  // and an unconfirmed address — look identical from the outside, and somebody
  // debugging a partner who "cannot log in" should not have to guess which.
  if (error) {
    console.error('[auth/signIn] credentials:', error.message);
    return { ok: false, error: GENERIC_CREDENTIALS_ERROR };
  }

  /**
   * THE PASSWORD WAS RIGHT. A failure past this line is NOT a credentials
   * failure, and must not be reported as one.
   *
   * This returned `invalidCredentials` for every outcome, and that is how a
   * broken account came to look like a typo: a signed-in user whose
   * `profiles` row cannot be read got the same red box as somebody who
   * mistyped their password, so the person retyped a correct password over and
   * over. `getSessionUser` fails closed on a missing profile — the right
   * behaviour — but the caller has to say what actually happened.
   *
   * This is not an enumeration leak: reaching it requires having already
   * proved the password.
   */
  let user = await getSessionUser();
  if (!user) {
    console.error('[auth/signIn] authenticated but no readable profile row');
    return { ok: false, error: 'auth.errors.profileMissing' };
  }

  /**
   * FINISHING A PARTNER REGISTRATION THAT COULD NOT FINISH AT SIGNUP.
   *
   * THIS IS NOW THE FALLBACK, not the normal path. `registerPartnerAgency`
   * creates the agency at signup with the service-role client, so an admin
   * sees the registration immediately. This still runs for the deployment that
   * has no `SUPABASE_SERVICE_ROLE_KEY` configured, and for the accounts that
   * registered before that changed — both of which have a draft and no agency,
   * and both of which would otherwise be stranded.
   *
   * When email confirmation is enabled, `auth.signUp()` returns no session, so
   * the agency form on /partners had no `auth.uid()` to authorise anything
   * with. It stored the agency draft on the user and left it there. This is the
   * applicant's first authenticated request, so this is where it completes.
   *
   * GATED ON THE ONLY SHAPE THAT CAN HAVE A DRAFT — a `student` with no agency,
   * which is what every signup lands as. An admin, or a partner who already has
   * an agency, never triggers the call, so the ordinary sign-in path is
   * unchanged for them.
   *
   * The function itself returns null rather than raising when there is no
   * draft, so an ordinary student signing in costs one cheap round trip and
   * nothing else. A failure here is logged and swallowed: the credentials were
   * valid, the person should be let in, and the draft survives for the next
   * attempt. Blocking sign-in over it would strand somebody outside an account
   * that exists.
   */
  if (user.role === 'student' && user.agencyId === null) {
    const { error: registrationError } = await supabase.rpc('register_partner_agency');
    if (registrationError) {
      console.error('[auth/signIn] partner registration', registrationError);
    } else {
      // `getSessionUser` is React-cached per request, and the role may have
      // just changed underneath it — re-read so the redirect below sends a
      // freshly-minted partner to the partner dashboard rather than the
      // student homepage.
      user = (await getSessionUserFresh()) ?? user;
    }
  }

  // Destination is derived from the role in the database, not from a
  // `redirectTo` the client supplied — otherwise the parameter becomes an
  // open-redirect and a way to probe protected routes.
  return { ok: true, data: { next: homepageForRole(user.role) } };
}

/**
 * Sign out.
 *
 * `supabase.auth.signOut()` does two things: it revokes the refresh token on
 * the Auth server, and it clears the local cookies through the cookie adapter.
 * The first is a network call, and it can fail.
 *
 * When it does, the adapter never runs and the cookies stay set — so the
 * redirect below would land on the login form with the browser STILL
 * authenticated, and the middleware would bounce it straight back to the
 * dashboard. The user would see a flicker and conclude the button is broken.
 *
 * So the cookies are cleared here regardless. Revocation is the stronger
 * guarantee and is attempted first; clearing the jar is the one this process
 * can always deliver.
 */
export async function signOut(): Promise<never> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();

  if (error) {
    const store = await cookies();
    for (const cookie of store.getAll()) {
      // Every Supabase auth cookie is `sb-<project-ref>-auth-token[.n]`.
      if (cookie.name.startsWith('sb-')) store.delete(cookie.name);
    }
  }

  revalidatePath('/', 'layout');
  redirect(routes.login);
}

/**
 * Public student registration.
 *
 * Note what is absent: any role or agency field. The database's
 * on_auth_user_created trigger hardcodes role='student' and agency_id=NULL,
 * so even if this action were called with extra metadata it could not
 * influence authorization.
 *
 * THERE IS NO SELF-SERVICE PATH TO `admin`, ANYWHERE. That has not changed.
 *
 * There IS now one to `partner`, and this comment used to say otherwise, so it
 * is worth being exact about the difference. `registerPartnerAgency` (see
 * features/agencies) lets an agency register itself, and the account it creates
 * is `partner` — but attached to a BRAND-NEW agency whose status is `pending`.
 * `is_active_partner()` requires `'active'`, so that account reads nothing at
 * all until an admin activates it from /admin/agencies. It is a role with no
 * privileges attached, not an escalation; the privileged step is still, and
 * only, an authenticated admin. The trigger below remains untouched.
 */
export async function signUpStudent(formData: FormData): Promise<ActionResult<{ email: string }>> {
  const parsed = signUpSchema.safeParse({
    fullName: formData.get('fullName'),
    email: formData.get('email'),
    password: formData.get('password'),
    confirmPassword: formData.get('confirmPassword'),
  });

  if (!parsed.success) {
    return { ok: false, error: 'auth.errors.invalidInput', fieldErrors: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      // Display data only. The trigger ignores everything else.
      data: { full_name: parsed.data.fullName },
      emailRedirectTo: `${siteConfig.url}${routes.login}`,
    },
  });

  if (error) {
    // Same reasoning as the partner form: a mail-rate limit is not a fact
    // about anybody's account, so it is named. See `registration-actions.ts`.
    console.error(
      `[auth/signUp] failed: status=${error.status ?? '?'} code=${error.code ?? '?'} ${error.message}`,
    );
    const rateLimited = error.status === 429 || (error.code ?? '').includes('rate_limit');
    return { ok: false, error: rateLimited ? 'auth.errors.rateLimited' : 'auth.errors.signUpFailed' };
  }

  return { ok: true, data: { email: parsed.data.email } };
}

/**
 * Password reset request.
 *
 * Always reports success, even for an address with no account — same
 * enumeration reasoning as sign-in. The user is told to check their inbox
 * either way.
 */
export async function requestPasswordReset(formData: FormData): Promise<ActionResult> {
  const parsed = forgotPasswordSchema.safeParse({ email: formData.get('email') });

  if (!parsed.success) {
    return { ok: false, error: 'auth.errors.invalidInput', fieldErrors: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${siteConfig.url}${routes.resetPassword}`,
  });

  return { ok: true, data: undefined };
}

/**
 * Completes a reset. Supabase has already established a recovery session from
 * the emailed link by the time this runs, so the user is authenticated — which
 * is why no token is accepted here. A token parameter would be one more thing
 * to validate and one more thing to get wrong.
 */
export async function updatePassword(formData: FormData): Promise<ActionResult> {
  const parsed = resetPasswordSchema.safeParse({
    password: formData.get('password'),
    confirmPassword: formData.get('confirmPassword'),
  });

  if (!parsed.success) {
    return { ok: false, error: 'auth.errors.invalidInput', fieldErrors: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, error: 'auth.errors.sessionExpired' };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { ok: false, error: 'auth.errors.resetFailed' };

  revalidatePath('/', 'layout');
  return { ok: true, data: undefined };
}
