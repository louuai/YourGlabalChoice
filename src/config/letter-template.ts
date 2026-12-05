/**
 * OFFICIAL ADMISSION & ACCEPTANCE LETTER — TEMPLATE
 * =================================================
 *
 * Every string in this file is transcribed VERBATIM from the client's own
 * document, `public/media/admission_confirmation.docx`. Nothing here was
 * written, summarised or improved by the implementation.
 *
 * WHY THAT MATTERS
 *
 * This letter states financial and immigration obligations — a tuition figure,
 * a payment deadline, a registration window. Those are the client's
 * commitments to a student, not copy. Rewording any of them would produce a
 * document that differs from the one the business actually signs, which is the
 * kind of difference that surfaces in a dispute.
 *
 * So: to change the wording, change the .docx and re-transcribe it here. Do
 * not edit these strings to make a layout fit.
 *
 * WHY IT IS NOT IN messages/{en,fr,ar}.json
 *
 * The admin interface is localised; this document is not. It is issued in
 * English, and a letter whose terms change wording according to whichever
 * language the operator happened to have selected would be a different legal
 * document each time. The chrome around the preview is translated; the
 * document itself is fixed.
 *
 * PLACEHOLDERS
 *
 * `{...}` markers are filled per student at render time. Anything the record
 * does not carry renders as a ruled blank — the same blank the paper form has
 * — rather than as an invented value.
 */

export const letterTemplate = {
  /** Assets extracted from the source .docx, byte-identical. */
  assets: {
    /** Ministry of Health / BSMI official letterhead. 972×330. */
    institutionLetterhead: '/images/letter/bsmi-letterhead.jpg',
    /** Your Choice — University education services mark. 1140×1280. */
    agencyMark: '/images/letter/your-choice-mark.jpg',
    /**
     * The official YCG seal, supplied by the client.
     *
     * It is applied ONLY when the letter has been signed by YCG — see the
     * `ycgSignedAt` guard in `LetterPreview`. A draft must never render the
     * seal: a plausible-looking stamp on an unissued document is exactly the
     * artefact that ends up forwarded to an embassy.
     *
     * This is a scanned/visual seal. It is not a cryptographic signature and
     * nothing in the product claims otherwise.
     */
    agencySeal: '/images/letter/ycg-seal.png' as string | null,
  },

  organisation: {
    name: 'YOUR CHOICE',
    subtitle: 'UNIVERSITY EDUCATION SERVICES',
    tagline: 'Official Educational Consultancy & Representative Partner',
    email: 'info@yourchoiceedu.com',
    web: 'www.yourchoiceedu.com',
  },

  /** Reference format from the document: YC/BSMI/2026/ADM-______ */
  referencePrefix: 'YC/BSMI/2026/ADM-',

  title: 'OFFICIAL ADMISSION & ACCEPTANCE LETTER',

  preamble:
    'This is to officially certify that YOUR CHOICE, as an authorized educational consultancy, has processed and secured the official academic admission for the student detailed below at Bukhara State Medical Institute named after Abu Ali ibn Sino (Republic of Uzbekistan):',

  /** Fixed for this intake, per the source document. */
  program: 'General Medicine (1st Year, English Medium)',
  academicYear: '2026–2027 (Fall Intake / September Session)',

  confirmation:
    'The student has successfully passed the preliminary evaluation process and is confirmed for enrollment. To finalize registration and obtain visa support, the student agrees to the following conditions:',

  /**
   * The four conditions, verbatim. The tuition amount and the deadlines are
   * the client's terms — see the file header before touching them.
   */
  conditions: [
    {
      label: 'Tuition Payment',
      text: 'The student is required to pay 50% of the annual tuition fee ($1,900 per semester) within 10 days from the issuance date of this letter to the designated bank account.',
    },
    {
      label: 'Visa & Arrival',
      text: 'Upon receiving the STUDENT VISA issued by BSMI, the student must arrive in Uzbekistan before the start of the relevant academic semester.',
    },
    {
      label: 'Legalization & Contract',
      text: 'The final study contract will be signed at the institute upon arrival after submitting original apostilled/legalized documents and completing registration.',
    },
    {
      label: 'Local Registration',
      text: 'The student must obtain temporary residency registration within 3 working days after arriving in Uzbekistan and obtain a PINFL number.',
    },
  ],

  acknowledgement:
    'By signing below, the agency confirms the issuance of this acceptance notification, and the student acknowledges and agrees to comply with all university rules, payment schedules, and immigration guidelines.',

  /**
   * The document carries TWO signature blocks. Both are part of the contract:
   * the agency issues, the student accepts. Neither may be dropped from the
   * rendered letter.
   */
  signatures: {
    agency: {
      heading: 'ISSUED BY (AGENCY STAMP & SIGNATURE):',
      party: 'Your Choice Education Services',
      role: 'Authorized Representative',
      caption: 'Authorized Signature & Official Seal',
    },
    student: {
      heading: 'STUDENT ACKNOWLEDGEMENT & SIGNATURE:',
      role: 'Applicant / Student',
      caption: 'Student Signature',
    },
  },

  fieldLabels: {
    fullName: 'Full Name (First & Last Name):',
    dateOfBirth: 'Date of Birth:',
    nationality: 'Nationality:',
    passport: 'Passport No / UID:',
    program: 'Program & Course:',
    academicYear: 'Academic Year:',
    refNo: 'Ref No:',
    date: 'Date:',
    studentName: 'Student Name:',
  },
} as const;
