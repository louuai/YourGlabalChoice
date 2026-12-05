import { z } from 'zod';
import { countryCode, email, fullName, phone } from '@/lib/validation';

export const contactSchema = z.object({
  fullName,
  email,
  phone,
  country: countryCode,
  message: z.string().trim().min(10, 'Tell us a little more').max(2000),
});

export type ContactInput = z.infer<typeof contactSchema>;
