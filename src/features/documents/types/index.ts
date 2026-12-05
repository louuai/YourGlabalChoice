export type DocumentKind =
  | 'passport'
  | 'diploma'
  | 'transcript'
  | 'photo'
  | 'medical_certificate'
  | 'contract'
  | 'other';

export type DocumentStatus = 'pending' | 'approved' | 'rejected';

export type StoredDocument = {
  id: string;
  studentId: string;
  kind: DocumentKind;
  status: DocumentStatus;
  /** Supabase Storage object path, not a public URL. */
  storagePath: string;
  fileName: string;
  sizeBytes: number;
  mimeType: string;
  uploadedBy: string;
  reviewedBy: string | null;
  rejectionReason: string | null;
  createdAt: string;
};

export const requiredDocumentKinds: DocumentKind[] = [
  'passport',
  'diploma',
  'transcript',
  'photo',
  'medical_certificate',
];
