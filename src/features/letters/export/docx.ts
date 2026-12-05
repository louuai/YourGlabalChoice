import 'server-only';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { deflateRaw, inflateRaw } from 'node:zlib';
import { promisify } from 'node:util';
import { letterTemplate as T } from '@/config/letter-template';

const deflate = promisify(deflateRaw);
const inflate = promisify(inflateRaw);

/**
 * DOCX EXPORT — BY FILLING THE CLIENT'S OWN DOCUMENT
 * ==================================================
 *
 * A .docx is a ZIP containing XML. This reads the client's original
 * `admission_confirmation.docx`, substitutes the student's details into the
 * blanks of `word/document.xml`, and writes the archive back out.
 *
 * WHY FILL THE ORIGINAL RATHER THAN GENERATE A NEW FILE
 *
 * The source document carries the BSMI letterhead, the Your Choice mark, the
 * fonts, the margins and the exact legal wording. Generating a fresh document
 * would mean reproducing all of it and getting it subtly wrong — a letter that
 * is nearly the client's is worse than one that is exactly theirs. Every byte
 * except the substituted blanks is the original file.
 *
 * WHY NO ZIP LIBRARY
 *
 * ZIP read/write for this narrow case is about a hundred lines against
 * `node:zlib`, which ships with Node. Adding `jszip` or `docxtemplater` would
 * mean a dependency (and a lockfile update the project has not run) for
 * something the platform already does. The reader below handles only what a
 * .docx actually contains — STORED and DEFLATE entries, no encryption, no
 * ZIP64 — and throws rather than guessing on anything else.
 *
 * WHAT IT DOES NOT DO
 *
 * It does not add a signature or a seal. The placeholders in the source
 * document stay as placeholders, because neither asset has been supplied and
 * a generated document that appears signed would be a forgery of your own
 * letterhead.
 */

/* -------------------------------------------------------------------------- */
/*  Minimal ZIP                                                               */
/* -------------------------------------------------------------------------- */

export type ZipEntry = { name: string; data: Buffer };

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c;
  }
  return table;
})();

function crc32(buffer: Buffer): number {
  let c = -1;
  for (let i = 0; i < buffer.length; i += 1) {
    c = CRC_TABLE[(c ^ buffer[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ -1) >>> 0;
}

/**
 * Reads every entry via the End of Central Directory record — not by scanning
 * for local headers, which is what breaks on files containing archive-like
 * byte sequences inside embedded images.
 */
async function readZip(buffer: Buffer): Promise<ZipEntry[]> {
  const eocdSignature = 0x06054b50;
  let eocd = -1;
  // The EOCD sits within the last 64KB (comment field is at most that).
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i -= 1) {
    if (buffer.readUInt32LE(i) === eocdSignature) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('[docx] Not a ZIP archive: no end-of-central-directory record.');

  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);

  const entries: ZipEntry[] = [];
  for (let i = 0; i < count; i += 1) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error('[docx] Corrupt central directory.');
    }
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);

    // Local header: name and extra lengths differ from the central copy.
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const raw = buffer.subarray(dataStart, dataStart + compressedSize);

    if (method === 0) entries.push({ name, data: Buffer.from(raw) });
    else if (method === 8) entries.push({ name, data: await inflate(raw) });
    else throw new Error(`[docx] Unsupported compression method ${method} for ${name}.`);

    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/**
 * Exported so the dossier packager can reuse it.
 *
 * It is a general, correct ZIP writer — DEFLATE, CRC-32, central directory,
 * EOCD — written for the .docx export and equally valid for an archive of
 * arbitrary files. Adding a ZIP dependency to package a dossier when this
 * already exists would be a lockfile change for nothing.
 */
export async function writeZip(entries: ZipEntry[]): Promise<Buffer> {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const compressed = await deflate(entry.data);
    const crc = crc32(entry.data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0, 6); // flags
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(0, 10); // time
    local.writeUInt16LE(0, 12); // date
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(0, 38); // external attrs
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);

    offset += local.length + name.length + compressed.length;
  }

  const centralBuffer = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...locals, centralBuffer, eocd]);
}

/* -------------------------------------------------------------------------- */
/*  Template fill                                                             */
/* -------------------------------------------------------------------------- */

/** XML text nodes must not carry raw &, < or >. */
const escapeXml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export type LetterFields = {
  fullName: string;
  dateOfBirth: string | null;
  nationality: string | null;
  passportNumber: string | null;
  academicYear: string;
  reference: string;
  issuedOn: string | null;
};

/**
 * Replaces the ruled blanks in the source document.
 *
 * Word splits a paragraph into runs, so a blank may be one `<w:t>` node or
 * several. Matching on the underscore runs themselves — rather than on
 * surrounding label text, which can be split arbitrarily — is what makes this
 * survive Word's formatting. Each blank is replaced once, in document order,
 * following the field order of the original letter.
 */
function fillDocumentXml(xml: string, fields: LetterFields): string {
  // Field order as it appears in the source document.
  const values = [
    fields.fullName,
    fields.dateOfBirth,
    fields.nationality,
    fields.passportNumber,
  ];

  let index = 0;
  let out = xml.replace(/(<w:t[^>]*>)(_{6,})(<\/w:t>)/g, (match, open: string, _u, close: string) => {
    // Signature rules sit after the four student fields; leave those blank —
    // they are signed by hand.
    if (index >= values.length) return match;
    const value = values[index];
    index += 1;
    return value ? `${open}${escapeXml(value)}${close}` : match;
  });

  // Reference: "YC/BSMI/2026/ADM-______"
  out = out.replace(
    /(YC\/BSMI\/2026\/ADM-)_+/g,
    (_m, prefix: string) => `${prefix}${escapeXml(fields.reference)}`,
  );

  // Date lines: "Date: ____ / ____ / 2026". Only the issuance date at the top
  // is filled; the two signature dates are written when signing.
  if (fields.issuedOn) {
    let dateFilled = false;
    out = out.replace(/(<w:t[^>]*>)(\s*_{2,}\s*\/\s*_{2,}\s*\/\s*\d{4})(<\/w:t>)/g, (m, open: string, _d, close: string) => {
      if (dateFilled) return m;
      dateFilled = true;
      return `${open}${escapeXml(fields.issuedOn!)}${close}`;
    });
  }

  return out;
}

/** Absolute path to the client's source document. */
const SOURCE = path.join(process.cwd(), 'public', 'media', 'admission_confirmation.docx');

/**
 * Produces a filled .docx for one student.
 * Throws if the source document is missing rather than emitting a blank file.
 */
export async function buildAdmissionLetterDocx(fields: LetterFields): Promise<Buffer> {
  const source = await readFile(SOURCE);
  const entries = await readZip(source);

  const documentIndex = entries.findIndex((e) => e.name === 'word/document.xml');
  if (documentIndex < 0) throw new Error('[docx] word/document.xml not found in the template.');

  const xml = entries[documentIndex]!.data.toString('utf8');
  entries[documentIndex] = {
    name: 'word/document.xml',
    data: Buffer.from(fillDocumentXml(xml, fields), 'utf8'),
  };

  return writeZip(entries);
}

/** `Adam-Diallo-YCG-L-2026-000012.docx` — safe on every filesystem. */
export function letterFileName(studentName: string, reference: string, extension: string) {
  const slug = studentName
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${slug || 'student'}-${reference}.${extension}`;
}

export { T as letterTemplateForExport };
