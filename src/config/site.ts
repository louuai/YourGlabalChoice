/**
 * BRAND & ORGANISATION FACTS — SINCARTAGINA AGENCY
 *
 * Static, non-secret information that appears in more than one place
 * (metadata, footer, structured data, contact page).
 *
 * Anything factual about the destination or the company lives here or in
 * `content.ts`, never inline in a component — so the client can correct it in
 * one edit. Every value below is transcribed from the agency's own published
 * site; nothing here was inferred.
 *
 * Fields marked PENDING hold placeholder values and are suppressed at the
 * render layer until real values arrive. A placeholder phone number on a live
 * admissions site is worse than no phone number at all.
 */

/** Set to false while a field still holds a placeholder. */
type Contactable = { value: string; published: boolean };

export const siteConfig = {
  name: 'SinCartagina Agency',
  shortName: 'SinCartagina',
  legalName: 'SinCartagina Agency',
  tagline: 'Study in China',
  /**
   * The Latin motto on the mark: "from Carthage to the Silk Road". It appears
   * on the hero badge and in the logo itself, so it lives here rather than in
   * the message files — it is a name, not a sentence, and it is not translated.
   */
  motto: 'A CARTHAGINE AD VIA SERICA',
  description:
    'SinCartagina Agency guides Tunisian and North African students to Chinese universities — orientation, admission file, visa, scholarships and arrival, from the first question to the first lecture.',
  url: process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000',
  ogImage: '/og/default.png',

  /**
   * THE DESTINATION, not a single institution.
   *
   * The key is still `university` because a dozen call sites read it — letters,
   * the dossier export, the student record. It no longer names one school: this
   * agency places students across a network, so the fields describe the
   * destination and the individual university is whatever a given case records.
   */
  university: {
    name: 'Chinese partner universities',
    shortName: 'China',
    city: 'Beijing · Shanghai · Wuhan · Guangzhou · Xi’an · Chengdu',
    country: 'China',
  },

  contact: {
    email: { value: 'sincartagina@gmail.com', published: true } satisfies Contactable,
    /* PENDING — the agency publishes no telephone line; Instagram DM is the
       channel it asks for. Suppressed until a real number arrives. */
    phone: { value: '', published: false } satisfies Contactable,
    whatsapp: { value: '', published: false } satisfies Contactable,
    address: { value: 'Hammamet, Tunisia', published: true } satisfies Contactable,
  },

  /** Local time, as published by the agency. */
  hours: { value: 'Monday – Saturday · 09:00 – 19:00 (Tunisia time)', published: true },

  /**
   * The three profiles the agency actually links. Instagram is first because
   * the agency names direct messages there as its preferred channel.
   */
  social: [
    { id: 'instagram', label: 'Instagram', url: 'https://www.instagram.com/sincartagina/', published: true },
    { id: 'facebook', label: 'Facebook', url: '', published: false },
    { id: 'tiktok', label: 'TikTok', url: '', published: false },
  ],
} as const;

export type SiteConfig = typeof siteConfig;

/** Contact rows cleared for display. */
export function publishedContact() {
  const { email, phone, address } = siteConfig.contact;
  return { email, phone, address };
}

/** Social profiles with a real URL. Empty today, so the footer omits the row. */
export function publishedSocial() {
  return siteConfig.social.filter((item) => item.published && item.url.length > 0);
}
