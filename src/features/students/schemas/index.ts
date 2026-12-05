import { z } from 'zod';
import { countryCode, email, fullName, isoDate, phone, uuid } from '@/lib/validation';

/** Shape used by both the public application form and the partner dashboard. */
export const studentSchema = z.object({
  fullName,
  email,
  phone,
  nationality: countryCode,
  dateOfBirth: isoDate,
  programId: z.string().min(1, 'Select a program'),
  passportNumber: z.string().trim().min(4, 'Enter the passport number').max(20),
  previousEducation: z.string().trim().min(2, 'Describe your previous education').max(200),
  notes: z.string().trim().max(2000).optional(),
});

export const createStudentSchema = studentSchema;

export const updateStudentSchema = studentSchema.partial().extend({ id: uuid });

export const studentFilterSchema = z.object({
  stage: z.string().optional(),
  source: z.enum(['direct', 'agency']).optional(),
  programId: z.string().optional(),
  agencyId: z.string().optional(),
});

export type StudentInput = z.infer<typeof studentSchema>;
export type StudentFilter = z.infer<typeof studentFilterSchema>;
