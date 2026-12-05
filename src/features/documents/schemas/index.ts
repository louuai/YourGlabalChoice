import { z } from 'zod';
import { uuid } from '@/lib/validation';

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export const acceptedMimeTypes = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const documentUploadSchema = z.object({
  studentId: uuid,
  kind: z.enum([
    'passport',
    'diploma',
    'transcript',
    'photo',
    'medical_certificate',
    'contract',
    'other',
  ]),
  file: z
    .instanceof(File, { message: 'Select a file' })
    .refine((file) => file.size <= MAX_DOCUMENT_BYTES, 'Files must be 10 MB or smaller')
    .refine(
      (file) => (acceptedMimeTypes as readonly string[]).includes(file.type),
      'Upload a PDF, JPG, PNG or WebP file',
    ),
});

export const documentReviewSchema = z
  .object({
    documentId: uuid,
    status: z.enum(['approved', 'rejected']),
    rejectionReason: z.string().trim().max(500).optional(),
  })
  .refine((data) => data.status !== 'rejected' || Boolean(data.rejectionReason), {
    message: 'Give a reason when rejecting a document',
    path: ['rejectionReason'],
  });

export type DocumentUploadInput = z.infer<typeof documentUploadSchema>;
export type DocumentReviewInput = z.infer<typeof documentReviewSchema>;
