export type StudentSource = 'direct' | 'agency';

export type ApplicationStage =
  | 'lead'
  | 'documents_pending'
  | 'under_review'
  | 'admitted'
  | 'letter_issued'
  | 'visa_processing'
  | 'arrived'
  | 'rejected'
  | 'withdrawn';

export type Student = {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  nationality: string;
  dateOfBirth: string;
  programId: string;
  source: StudentSource;
  /** Null for direct applicants; set for agency-submitted students. */
  agencyId: string | null;
  stage: ApplicationStage;
  createdAt: string;
  updatedAt: string;
};

export const applicationStages: ApplicationStage[] = [
  'lead',
  'documents_pending',
  'under_review',
  'admitted',
  'letter_issued',
  'visa_processing',
  'arrived',
];
