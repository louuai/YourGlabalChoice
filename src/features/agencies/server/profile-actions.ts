'use server';

import { z } from 'zod';
import { requireUser } from '@/lib/auth/guards';
import { createClient } from '@/lib/supabase/server';
import { usingMockData } from '@/lib/data';
import type { ActionResult } from '@/types';

/**
 * YOUR OWN ACCOUNT
 * ================
 *
 * The one mutation a partner is allowed to make about themselves, and the
 * narrowest possible version of it: display name and phone number.
 *
 * WHAT IS ABSENT, AND WHY IT IS ABSENT AT EVERY LAYER
 *
 *   `role`       — not in the schema, not in the update, and refused by RLS.
 *   `agency_id`  — likewise.
 *   `email`      — changing it means re-verifying it, which is Supabase Auth's
 *                  job, not a profile update.
 *
 * `profiles_update_self` is written:
 *
 *     using (id = auth.uid())
 *     with check (
 *       id = auth.uid()
 *       and role = public.current_role_name()
 *       and agency_id is not distinct from public.current_agency_id()
 *     )
 *
 * The USING clause decides which row may be touched; the WITH CHECK decides
 * what it may become. So even a request that names `role` and `agency_id`
 * explicitly is refused by the database — the row it would produce is not one
 * this caller is permitted to write.
 *
 * THE SCHEMA BELOW IS THEREFORE NOT THE CONTROL. It is a courtesy that stops a
 * pointless round trip. The control is the policy, and it is the reason a
 * partner "must never submit agency_id as a trusted client field" is satisfied
 * here by construction: there is nowhere to put it.
 *
 * `.eq('id', user.id)` is likewise belt-and-braces. RLS already restricts the
 * statement to the caller's own row; naming it means a future edit that widened
 * the policy would not silently turn this into a mass update.
 */
const profileSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name').max(120),
  phone: z.string().trim().max(32).optional().or(z.literal('')),
});

export async function updateOwnProfile(formData: FormData): Promise<ActionResult> {
  // `requireUser`, not `requireRole('partner')`: this is the "edit my own name"
  // action and there is nothing partner-specific about it. Narrowing it to one
  // role would mean a second copy the day an admin needs the same screen.
  const user = await requireUser();

  const parsed = profileSchema.safeParse({
    fullName: formData.get('fullName'),
    phone: formData.get('phone') ?? '',
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: 'partner.settings.errors.invalidInput',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  // Mock mode has no database and no session to write to. Reporting success
  // would be a lie the settings screen then renders as saved.
  if (usingMockData) return { ok: false, error: 'partner.settings.errors.mockMode' };

  const supabase = await createClient();
  const { error } = await supabase
    .from('profiles')
    .update({
      full_name: parsed.data.fullName,
      phone: parsed.data.phone || null,
    })
    .eq('id', user.id);

  if (error) {
    console.error('[partner/settings]', error);
    return { ok: false, error: 'partner.settings.errors.failed' };
  }

  // No `revalidateAdmin()` here: nothing on an admin screen changes, and the
  // settings page is `force-dynamic` and refreshed by its own form.
  return { ok: true, data: undefined };
}
