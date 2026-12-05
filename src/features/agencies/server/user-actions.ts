'use server';

import { z } from 'zod';
import { requireRole } from '@/lib/auth/guards';
import { revalidateAdmin } from '@/lib/data/revalidate';
import { getRepositories, repositoryContext } from '@/lib/data';
import { createAdminClient } from '@/lib/supabase/admin';
import { email as emailRule, fullName as fullNameRule, password as passwordRule } from '@/lib/validation';
import type { ActionResult } from '@/types';

/**
 * AGENCY MEMBERSHIP — ADMIN MUTATIONS
 * ===================================
 *
 * Who can sign in for an agency. Three layers refuse a non-admin, and it is
 * worth naming which one actually holds:
 *
 *   1. `requireRole('admin')` here — so the UI gets a typed error instead of a
 *      raw SQLSTATE, and so an unauthenticated request never reaches the data
 *      layer at all.
 *   2. the repository's own `ctx.role` check — so the mock behaves like
 *      production and the tests can prove it.
 *   3. `assign_role()` inside the database, which re-derives the caller's role
 *      from `profiles` and raises `insufficient_privilege` otherwise.
 *
 * ONLY THE THIRD IS A CONTROL. The first two are ergonomics. If they were
 * deleted, this would still be safe; if the third were deleted, nothing else
 * would save it.
 *
 * THE ADMIN CREATES THE ACCOUNT NOW — IT USED TO ONLY ATTACH ONE
 * --------------------------------------------------------------
 * This file used to say there was no "create a partner user" action, because
 * creating an account means handling somebody's password and the application
 * never did. So an admin could only attach an account the person had already
 * registered themselves: look the address up, then attach it.
 *
 * That was a real cost paid by the office. An admin who wanted to set up a
 * partner had to first talk the partner through registering, then find them,
 * then attach them — three steps across two people, for one account. The
 * office asked for the obvious thing instead: type an address and a password,
 * and hand them over.
 *
 * So `createAgencyUser` creates the auth account with the service-role client
 * — the only caller the Auth API lets mint an account for somebody else — and
 * then attaches it THROUGH `assign_role()`, exactly as the old flow did. The
 * privileged step is unchanged and still audited; only the account's existence
 * is new. The lookup-and-attach pair is gone, and so is the dialog that drove
 * it.
 *
 * WHAT THE ADMIN IS TRUSTED WITH, STATED PLAINLY: they choose the password,
 * which means they know it until the partner changes it. That is the same
 * trust any admin console places in an administrator, and it is why the form
 * tells them to have the partner change it. The alternative — an invitation
 * mail — needs an email provider this project does not have, and inventing one
 * is exactly what this codebase refuses to do.
 */

const createSchema = z
  .object({
    agencyId: z.string().min(1),
    fullName: fullNameRule,
    email: emailRule,
    password: passwordRule,
    confirmPassword: z.string(),
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

/**
 * Create a partner account for an agency: address, password, done.
 *
 * THE ORDER IS DELIBERATE AND SO IS THE ROLLBACK.
 *
 *   1. Refuse early if the address already has an account. Supabase would
 *      refuse too, but with a message written for a developer; an admin
 *      deserves to be told that the person already exists, which is a
 *      different problem with a different fix. This is not an enumeration
 *      leak — the caller has already proved they are an admin.
 *   2. Create the auth account. `email_confirm: true`, because an admin
 *      handing over a password in person has already established that the
 *      address belongs to them, and a confirmation mail the partner never
 *      receives would leave an account that cannot be used.
 *   3. Attach it through `assign_role()`, which re-derives the caller's role
 *      inside the database and writes the audit row. The service-role client
 *      is NOT used for this: creating an account is the only thing it is for.
 *   4. If the attach fails, delete the account just created. A half-made
 *      account — a login that exists, belongs to nobody, and holds the address
 *      so a retry cannot reuse it — is the worst outcome available here.
 */
export async function createAgencyUser(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');

  const parsed = createSchema.safeParse({
    agencyId: formData.get('agencyId'),
    fullName: formData.get('fullName'),
    email: formData.get('email'),
    password: formData.get('password'),
    confirmPassword: formData.get('confirmPassword'),
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: 'admin.agencies.users.errors.invalidInput',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const data = parsed.data;
  const ctx = repositoryContext(user);
  const repos = getRepositories();

  const admin = createAdminClient();
  if (!admin) {
    // Honest rather than broken. The deployment has no secret key, so no
    // process here can mint an account, and saying so is more use than a
    // failure the admin will read as a bug in the form.
    return { ok: false, error: 'admin.agencies.users.errors.accountsNotConfigured' };
  }

  const existing = await repos.partners.lookupUserByEmail(ctx, data.email);
  if (existing) return { ok: false, error: 'admin.agencies.users.errors.emailTaken' };

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: data.email,
    password: data.password,
    email_confirm: true,
    // Display fields only. `handle_new_auth_user` reads these and hardcodes
    // role='student' with no agency — the promotion is step 3, in the database.
    user_metadata: { full_name: data.fullName },
  });

  if (createError || !created.user) {
    console.error('[agencies/createUser] createUser:', createError?.message);
    return { ok: false, error: 'admin.agencies.users.errors.createFailed' };
  }

  const attached = await repos.partners.attachUser(ctx, created.user.id, data.agencyId);
  if (!attached.ok) {
    await admin.auth.admin.deleteUser(created.user.id);
    return { ok: false, error: `admin.agencies.users.errors.${attached.error ?? 'unknown'}` };
  }

  revalidateAdmin();
  return { ok: true, data: undefined };
}

/**
 * Take somebody's partner access away.
 *
 * The account is kept and returned to `student` with no agency — what every
 * signup starts as. Nothing is deleted, so the person can be attached again
 * without registering a second time, and no student, application or document
 * changes hands.
 *
 * SEPARATE FROM `attachAgencyUser`, with its own confirmation in the UI,
 * because it removes a person's access to a live pipeline.
 */
export async function detachAgencyUser(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');

  const parsed = z
    .object({ userId: z.string().min(1) })
    .safeParse({ userId: formData.get('userId') });
  if (!parsed.success) return { ok: false, error: 'admin.agencies.users.errors.invalidInput' };

  /**
   * AN ADMIN CANNOT DETACH THEMSELVES HERE, and the reason is narrow: this
   * screen only ever lists partners, so a matching id would mean an admin row
   * carrying an agency — a state `profiles_role_agency_ck` forbids. Refusing it
   * turns an impossible-but-catastrophic case (an admin demoting themselves to
   * `student` and losing the admin area) into a stated error.
   */
  if (parsed.data.userId === user.id) {
    return { ok: false, error: 'admin.agencies.users.errors.cannotDetachSelf' };
  }

  const result = await getRepositories().partners.detachUser(
    repositoryContext(user),
    parsed.data.userId,
  );
  if (!result.ok) {
    return { ok: false, error: `admin.agencies.users.errors.${result.error ?? 'unknown'}` };
  }

  revalidateAdmin();
  return { ok: true, data: undefined };
}
