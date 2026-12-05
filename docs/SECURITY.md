# Security model

How authorization works in this platform, what is enforced where, and the
procedures that must not be improvised.

---

## 1. The three layers

Authorization is enforced three times, deliberately. Each layer assumes the one
above it has been bypassed.

| Layer | Where | Protects against | Can be bypassed by |
| --- | --- | --- | --- |
| **RLS** | PostgreSQL | Everything, including direct PostgREST calls with a valid anon key | Nothing reachable from a browser. Only the service-role key, which never leaves the server |
| **Server guards** | `src/lib/auth/guards.ts` | Pages and Server Actions | Nothing — but it does not protect the database |
| **Middleware** | `src/middleware.ts` | Wrong-role navigation, unauthenticated page loads | Anyone calling the API directly |

**Middleware is a user-experience layer, not a security boundary.** It exists so
a signed-out visitor gets a sign-in page instead of a dashboard shell that fails
to load. It runs before the page, cannot protect a Server Action, and is
irrelevant to someone talking to PostgREST.

**RLS is the only layer that matters against a determined attacker.** Every
policy derives identity from `auth.uid()` and reads role and agency from
`public.profiles`. Nothing is ever taken from a request body, a URL parameter,
a form field, or a JWT claim the client could mint.

---

## 2. Where role comes from

```
auth.users            Supabase Auth. Authentication only.
     ↓  (on_auth_user_created trigger — forces role='student')
public.profiles       Application identity. THE authoritative role + agency.
     ↓  (current_role_name(), current_agency_id(), is_active_partner())
RLS policies
     ↓
protected data
```

`user_metadata` is **never** consulted for authorization. It is browser-supplied
at signup, so a visitor could register with `{"role":"admin"}`. Sprint 2 read
role from it; Sprint 3 removed that. The signup trigger hardcodes
`role = 'student'` and `agency_id = NULL` and ignores metadata entirely, apart
from the display name.

There is **no self-service path to `partner` or `admin`** anywhere in the
application. Elevation happens only through `public.assign_role()`, which
re-derives the caller's own role from the database before doing anything.

---

## 3. Security test matrix

Generated from `supabase/tests/10_security_matrix.sql`, which runs against a
real PostgreSQL instance. **48/48 passing.**

Legend: ✅ permitted · ❌ denied by RLS · — not applicable

### Profiles

| Actor | Read | Create | Update | Delete |
| --- | --- | --- | --- | --- |
| Admin | ✅ all | ❌ trigger only | ✅ all | ❌ cascade only |
| Partner | ✅ self + agency colleagues | ❌ | ✅ self, display fields only | ❌ |
| Student | ✅ self | ❌ | ✅ self, display fields only | ❌ |
| Anonymous | ❌ | ❌ | ❌ | ❌ |

Self-update carries `WITH CHECK (role = current_role_name() AND agency_id IS NOT DISTINCT FROM current_agency_id())`, so a user may edit their own name but cannot change their own role or agency.

### Agencies

| Actor | Read | Create | Update | Delete |
| --- | --- | --- | --- | --- |
| Admin | ✅ all, incl. `commission_rate` | ✅ | ✅ | ✅ |
| Partner | ✅ own only, **without `commission_rate`** | ❌ | ❌ | ❌ |
| Student | ❌ | ❌ | ❌ | ❌ |
| Anonymous | ❌ | ❌ | ❌ | ❌ |

`commission_rate` is revoked at **column level** from `authenticated`, so even
the partner who owns the row cannot read it. Admins read it through
`agency_commission_rate()`.

### Students · Applications · Documents

| Actor | Read | Create | Update | Delete |
| --- | --- | --- | --- | --- |
| Admin | ✅ all | ✅ | ✅ | ✅ |
| Partner (active agency) | ✅ own agency only | ✅ pinned to own agency | ✅ students only | ❌ |
| Partner (suspended agency) | ❌ | ❌ | ❌ | ❌ |
| Student | ✅ own only | ✅ own documents | ❌ | ❌ |
| Anonymous | ❌ | ❌ | ❌ | ❌ |

A partner cannot advance an application stage or approve a document — that
would be marking their own homework. Both are admin-only.

Suspending an agency revokes access immediately, because `is_active_partner()`
joins to `agencies.status` rather than checking the role alone.

### Application events · Audit logs

| Actor | Read | Create | Update | Delete |
| --- | --- | --- | --- | --- |
| Admin | ✅ | ✅ events / ❌ audit | ❌ | ❌ |
| Partner | ✅ own agency | ❌ | ❌ | ❌ |
| Student | ✅ own | ❌ | ❌ | ❌ |
| Anonymous | ❌ | ❌ | ❌ | ❌ |

Both tables are append-only. No UPDATE or DELETE policy exists, and a trigger
rejects the operation even for privileged connections. Audit rows are written
solely by `write_audit()`, a SECURITY DEFINER function — no role holds INSERT.

### Admission letters · Verification tokens

| Actor | Read | Create | Update | Delete |
| --- | --- | --- | --- | --- |
| Admin | ✅ all | ✅ | ✅ | ✅ |
| Partner | ✅ own agency, **issued/revoked only** | ❌ | ❌ | ❌ |
| Student | ✅ own, **issued/revoked only** | ❌ | ❌ | ❌ |
| Anonymous | ❌ | ❌ | ❌ | ❌ |

`verification_tokens` has **no SELECT policy for anyone, including admins.** If
the table were readable, a leaked anon key would let someone enumerate hashes
and correlate them to letters. Lookup happens only through `verify_letter()`.

### Programs (the one public table)

| Actor | Read | Create | Update | Delete |
| --- | --- | --- | --- | --- |
| Admin | ✅ all | ✅ | ✅ | ✅ |
| Everyone else | ✅ `is_active = true` only | ❌ | ❌ | ❌ |

### Storage

| Actor | `student-documents` | `admission-letters` |
| --- | --- | --- |
| Admin | read / write / delete | read / write / delete |
| Partner | read + upload, own agency only | read only, own agency |
| Student | read + upload, own only | read only, own |
| Anonymous | ❌ | ❌ |

Both buckets are private. Ownership is derived from the first path segment
(`{student_id}/{document_id}/{filename}`), and the path is always constructed
server-side — a client-supplied path would let a partner write into another
agency's folder and have the policy agree.

---

## 4. Verified attacks

Each of these is an executable test, not an assertion:

| Attack | Result |
| --- | --- |
| Sign up with `{"role":"admin"}` in user metadata | Profile created as `student` |
| Sign up with a forged `agency_id` | `agency_id` is NULL |
| Partner A inserts a student into Agency B | Blocked by `WITH CHECK` |
| Partner A moves their student to Agency B | Blocked by `WITH CHECK` |
| Partner inserts a student as `source = 'direct'` | Blocked |
| Student updates their own `role` to `admin` | Blocked |
| Student attaches themselves to an agency | Blocked |
| Partner calls `assign_role()` to elevate itself | Raises `insufficient_privilege` |
| Partner approves their own student's document | Blocked |
| Student advances their own application stage | Blocked |
| Partner reads `commission_rate` | `42501` insufficient privilege |
| Partner reads another agency | 0 rows |
| Admin edits or deletes an application event | Blocked by trigger |
| Admin deletes an audit log | Blocked by trigger |
| Admin changes an application reference | Blocked by trigger |
| Anonymous reads students, documents or profiles | 0 rows / no privilege |
| Verification with a wrong token | 0 rows |
| Verification after the letter is revoked | 0 rows |
| Partner uploads into another agency's storage folder | Blocked |

Run them:

```bash
supabase db reset
psql "$DATABASE_URL" -f supabase/tests/10_security_matrix.sql
```

The suite exits non-zero if any test fails. Wire it into CI before Sprint 4.

---

## 5. Admin bootstrap

There is no way to create the first admin from the application, by design.

1. Create the account through normal sign-up, or via the Supabase dashboard
   (**Authentication → Users → Add user**). The signup trigger gives it
   `role = 'student'`.
2. Promote it **once**, manually, in the Supabase SQL editor:

   ```sql
   update public.profiles set role = 'admin' where email = 'you@yourdomain.com';
   ```

3. Verify:

   ```sql
   select id, email, role from public.profiles where role = 'admin';
   ```

4. Every subsequent admin and partner goes through the audited function, signed
   in as that admin:

   ```sql
   select public.assign_role('<user-uuid>', 'partner', '<agency-uuid>');
   select public.assign_role('<user-uuid>', 'admin');
   ```

Step 2 is the only direct write to `profiles.role` that should ever happen.
Everything after it is auditable in `audit_logs`.

---

## 6. Environment variables

| Variable | Exposure | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Browser | Safe. Public by design |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser | Safe **only because RLS exists**. It grants no access on its own |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only | **Bypasses all RLS.** Never import it into a Client Component, never prefix it with `NEXT_PUBLIC_`, never send it to the browser |

The anon key being public is not a weakness — it is the design. It identifies
the project; RLS decides what it can reach. That is also why a permissive
policy is a total compromise rather than a partial one.

Nothing in this repository currently uses the service-role key. If a privileged
server-only operation ever needs it, it must live in a Server Action or route
handler and never be passed to a component.

---

## 7. Known gaps for Sprint 4

1. **No rate limiting** on sign-in or password reset. Supabase applies some at
   the platform level; add application-level throttling before launch.
2. **`verify_letter()` is unthrottled**, so tokens can be brute-forced in
   principle. They are 256-bit-equivalent random values, so this is currently
   theoretical, but the endpoint should still be rate-limited.
3. **No MFA** for admin accounts. Supabase supports TOTP; worth enabling before
   real student data exists.
4. **No CI enforcement** of the security suite. It passes locally; it should
   block merges.
5. **Partner UPDATE on applications is absent entirely.** If the product needs
   partners to edit anything, add a narrow column-scoped policy — do not widen
   the existing one.
6. **Storage paths are validated but not verified against the `documents` row.**
   A future check could assert that a `storage_path` matches an existing
   document id.
