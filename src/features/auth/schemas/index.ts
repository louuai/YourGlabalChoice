import { z } from 'zod';
import { email, fullName, password } from '@/lib/validation';

export const signInSchema = z.object({
  email,
  // No strength rules on sign-in: the password already exists, and applying
  // the policy here would leak which accounts predate the current rules.
  password: z.string().min(1, 'Enter your password'),
});

export const signUpSchema = z
  .object({ fullName, email, password, confirmPassword: z.string() })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z
  .object({ password, confirmPassword: z.string() })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export type SignInInput = z.infer<typeof signInSchema>;
export type SignUpInput = z.infer<typeof signUpSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
