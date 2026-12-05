import { z } from 'zod';
import { countryCode, email, password, phone } from '@/lib/validation';

export const agencyApplicationSchema = z.object({
  name: z.string().trim().min(2, 'Enter the agency name').max(120),
  legalName: z.string().trim().min(2, 'Enter the registered legal name').max(160),
  country: countryCode,
  contactEmail: email,
  contactPhone: phone,
  website: z.string().trim().url('Enter a valid URL').optional().or(z.literal('')),
  yearsActive: z.coerce.number().int().min(0).max(100),
  message: z.string().trim().max(2000).optional(),
});

export type AgencyApplicationInput = z.infer<typeof agencyApplicationSchema>;

/**
 * WHAT AN AGENCY FILLS IN ON /partners TO REGISTER ITSELF.
 *
 * Two things at once, and they are genuinely two things: the AGENCY (a company
 * YCG may later work with) and the PERSON who will sign in. The database keeps
 * them apart too — `agencies` and `profiles` — and this form is the only place
 * a visitor supplies both.
 *
 * DELIBERATELY SHORTER THAN `agencyApplicationSchema` ABOVE. That one is a
 * sales pitch (website, years active, a covering message) collected before any
 * relationship exists. This one is a registration: the minimum needed to create
 * a company record and an account, because every extra field on a signup form
 * is a reason not to finish it. The pitch belongs in the conversation the admin
 * has before activating.
 *
 * NOTHING HERE DECIDES ANYTHING. There is no status field, no commission, no
 * role. The agency is created `pending` and the account gets `partner` with no
 * access — both hardcoded in `register_partner_agency()`, in the database,
 * where the browser cannot reach them.
 */
export const partnerRegistrationSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter the agency name').max(120),
    legalName: z.string().trim().min(2, 'Enter the registered legal name').max(160),
    country: countryCode,
    contactPhone: phone.optional().or(z.literal('')),
    /** The person who will sign in — not the agency's switchboard. */
    fullName: z.string().trim().min(2, 'Enter your full name').max(120),
    email,
    password,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export type PartnerRegistrationInput = z.infer<typeof partnerRegistrationSchema>;

/**
 * WHAT AN ADMIN MAY SET ON AN AGENCY.
 *
 * Deliberately NOT the same shape as `agencyApplicationSchema` above, which is
 * the public "become a partner" form: that one collects a pitch (website, years
 * active, a message) and this one records a commercial relationship. One shared
 * schema would mean either an admin typing a sales pitch or an applicant
 * setting their own commission.
 *
 * `status` IS ABSENT, and that is the point. Activating or suspending an agency
 * cuts off every one of its users at the database — `is_active_partner()` joins
 * to `agencies.status`. It moves through its own action with its own
 * confirmation, so that editing a phone number can never revoke a company's
 * access.
 */
export const agencySchema = z.object({
  name: z.string().trim().min(2, 'Enter the agency name').max(120),
  legalName: z.string().trim().min(2, 'Enter the registered legal name').max(160),
  country: countryCode,
  // Optional, unlike on the public form: an agency record can exist before
  // anyone has supplied a contact. Empty string is normalised to null in the
  // action, so the column holds an absence rather than a blank.
  contactEmail: email.optional().or(z.literal('')),
  contactPhone: phone.optional().or(z.literal('')),
  /**
   * Entered as a PERCENTAGE, stored as a fraction — the database CHECK is
   * `between 0 and 1`. Nobody negotiating a partner agreement says "zero point
   * one"; they say "ten percent". So that is what the form asks for, and the
   * action divides once, in one place.
   */
  commissionPercent: z.coerce
    .number()
    .min(0, 'Commission cannot be negative')
    .max(100, 'Commission cannot exceed 100%'),
  contractSignedAt: z.string().trim().optional().or(z.literal('')),
});

export type AgencyFormInput = z.infer<typeof agencySchema>;

/** The three states an agency can be moved between. */
export const agencyStatusSchema = z.enum(['pending', 'active', 'suspended']);
