import 'server-only';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { letterTemplate } from '@/config/letter-template';

/**
 * THE YCG SEAL, FOR EVERY DOCUMENT THAT CARRIES IT
 * ================================================
 *
 * The client's scanned stamp. It lives with the letter because the letter
 * declared it (`letterTemplate.assets.agencySeal`), and it is read through
 * that constant so there is ONE path to change the day a new scan arrives.
 *
 * Two exports share it: the contract PDF and the receipt PDF. It also carried
 * a WordprocessingML helper while those two documents were .docx rebuilds;
 * both now fill the client's own file instead, so the helper went with them
 * rather than sitting here unused waiting for a caller that will not come.
 *
 * IT IS A SCANNED, VISUAL SEAL — NOT A CRYPTOGRAPHIC SIGNATURE. Every surface
 * that renders it says so in its caption, and nothing in this product claims
 * otherwise.
 *
 * WHERE THE GATE LIVES: not here. This module only produces the bytes. Whether
 * a given document may show them is decided by the document's own signature
 * timestamp, at each call site, because that is the fact that authorises the
 * stamp — a shared helper that decided it would be one place to get it wrong
 * for every document at once.
 */

/** The scan's real pixel dimensions. A round stamp must not print oval. */
export const SEAL_PIXELS = { width: 360, height: 367 } as const;

/**
 * The seal's bytes, or null when the asset is absent.
 *
 * Returns null rather than throwing: a document without a stamp is still a
 * valid document, and failing a whole download because a decoration is missing
 * would take the document away over its ornament.
 */
export async function readSeal(): Promise<Buffer | null> {
  const asset = letterTemplate.assets.agencySeal;
  if (!asset) return null;
  try {
    // `public/` is served at the web root, so the configured value is a URL
    // path; on disk it hangs off the project root.
    return await readFile(path.join(process.cwd(), 'public', asset.replace(/^\//, '')));
  } catch {
    return null;
  }
}
