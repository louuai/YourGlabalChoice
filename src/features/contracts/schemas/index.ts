/**
 * WHAT THE RETURNED, STUDENT-SIGNED CONTRACT MAY BE.
 *
 * Exactly the list in `contract_signed_mime_type`'s CHECK constraint and in the
 * `student-contracts` bucket's `allowed_mime_types`. Kept here rather than in
 * the repository so the file input's `accept`, the Zod schema, the repository
 * and the mock all read the same array — three copies of a MIME list is how a
 * browser offers a file the database then refuses.
 *
 * WIDER THAN THE ADMISSION LETTER'S BUCKET, ON PURPOSE. The letters bucket is
 * PDF-only because a letter is generated. A contract comes BACK from a student
 * as whatever they could produce — a scan, or a photograph taken on a phone in
 * a country where a scanner is not a given. Refusing a legible photograph of a
 * signed contract would mean the case cannot proceed for a reason that is not
 * about the contract.
 */
export const CONTRACT_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type ContractMimeType = (typeof CONTRACT_MIME_TYPES)[number];

/** 20 MB, matching the `student-contracts` bucket's `file_size_limit`. */
export const CONTRACT_MAX_BYTES = 20 * 1024 * 1024;
