import { z } from 'zod';
import { uuid } from '@/lib/validation';

export const advanceApplicationSchema = z.object({
  applicationId: uuid,
  stage: z.enum([
    'lead',
    'documents_pending',
    'under_review',
    'admitted',
    'letter_issued',
    'visa_processing',
    'arrived',
    'rejected',
    'withdrawn',
  ]),
  note: z.string().trim().max(1000).optional(),
});

export type AdvanceApplicationInput = z.infer<typeof advanceApplicationSchema>;
