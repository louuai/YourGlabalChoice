export type LetterStatus = 'draft' | 'issued' | 'revoked';

export type AdmissionLetter = {
  id: string;
  /** Human-readable code printed on the letter, e.g. YCG-2026-004821. */
  reference: string;
  studentId: string;
  applicationId: string;
  programName: string;
  academicYear: string;
  status: LetterStatus;
  issuedAt: string | null;
  revokedAt: string | null;
  /** Public verification URL encoded into the QR code. */
  verifyUrl: string;
  pdfPath: string | null;
};

export type VerificationResult =
  | { found: false }
  | {
      found: true;
      reference: string;
      studentName: string;
      programName: string;
      status: LetterStatus;
      issuedAt: string | null;
    };
