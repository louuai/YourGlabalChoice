/**
 * MARKETING CONTENT & CLAIMS REGISTRY
 * ===================================
 *
 * This file is the single place where a factual assertion about Your Choice
 * Global or Bukhara State Medical Institute can enter the website.
 *
 * WHY IT WORKS THIS WAY
 * ---------------------
 * This is an admissions brand. A student reads a number on this page and makes
 * a six-year, life-altering decision on it. So the architecture makes an
 * unverified claim *impossible to render by accident*: every factual item
 * carries a `status`, and the components filter on it. Nothing marked
 * `'pending'` reaches the DOM.
 *
 * The practical consequence: the client fills in real figures and flips a
 * status here, and the section appears. No component is touched, no layout
 * changes, no developer is needed.
 *
 * THE THREE STATUSES
 * ------------------
 *   'verified'  Confirmed by the client in writing, or a matter of public
 *               record that anyone can check. Renders.
 *   'pending'   Plausible but unconfirmed. Does NOT render. Kept here so the
 *               shape is ready and the gap is visible.
 *   'internal'  Deliberately not a public claim (a service commitment we
 *               choose to describe qualitatively instead). Renders as copy,
 *               never as a statistic.
 *
 * RULE FOR ANY FUTURE EDIT
 * ------------------------
 * If you cannot point to where a number came from, it is `'pending'`.
 * "It sounds about right" is not a source.
 */

export type ClaimStatus = 'verified' | 'pending' | 'internal';

/** A factual item that must prove itself before it is allowed on the page. */
export type Claim<T> = {
  status: ClaimStatus;
  value: T;
  /** Where this came from, or what is needed to verify it. */
  source: string;
};

/** Only `verified` claims are ever handed to a component. */
export function isPublishable<T>(claim: Claim<T>): boolean {
  return claim.status === 'verified';
}

/** Narrows a list of claims to the ones cleared for publication. */
export function published<T>(claims: readonly Claim<T>[]): T[] {
  return claims.filter(isPublishable).map((claim) => claim.value);
}

/* ==========================================================================
   STATISTICS
   --------------------------------------------------------------------------
   Every figure that previously appeared here (students placed, countries
   represented, partner agencies, acceptance rate, letters issued, response
   time, retention) was invented during design to fill the layout. All of it
   is now `pending` and therefore invisible.

   To publish: set `status: 'verified'`, put the real figure in `value`, and
   record where it came from in `source`. The statistics band renders itself
   as soon as at least one entry is verified.
   ========================================================================== */

export type StatFigure = {
  id: string;
  value: number;
  labelKey: string;
  suffix?: string;
  decimals?: number;
};

export const statistics: readonly Claim<StatFigure>[] = [
  /*
   * SOURCE FOR ALL FOUR: the agency's own published site, the figures it
   * displays in its hero band. They are the client's claims about the client's
   * own business, which is exactly the provenance this system asks for — it is
   * not our place to audit them, only to record where they came from so that
   * nobody later mistakes them for something we measured.
   *
   * The acceptance rate is the one worth re-reading before a campaign: a
   * percentage with no stated denominator is the figure a regulator asks about
   * first. Ask the agency what it divides by.
   */
  {
    status: 'verified',
    source: 'Published by the agency on its own site (hero band): 6 Chinese cities.',
    value: { id: 'cities', value: 6, labelKey: 'home.stats.cities' },
  },
  {
    status: 'verified',
    source: 'Published by the agency on its own site (hero band): 98% acceptance rate.',
    value: { id: 'acceptance', value: 98, labelKey: 'home.stats.acceptance', suffix: '%' },
  },
  {
    status: 'verified',
    source: 'Published by the agency on its own site (hero band): 50+ universities reachable.',
    value: { id: 'universities', value: 50, labelKey: 'home.stats.universities', suffix: '+' },
  },
  {
    status: 'verified',
    source: 'Published by the agency on its own site (hero band): 500+ students guided.',
    value: { id: 'students', value: 500, labelKey: 'home.stats.students', suffix: '+' },
  },
  {
    status: 'pending',
    source: 'The agency has not published a figure for admission letters issued.',
    value: { id: 'letters', value: 0, labelKey: 'home.metrics.letters', suffix: '+' },
  },
  {
    status: 'pending',
    source: 'The agency has not published the year it began operating.',
    value: { id: 'years', value: 0, labelKey: 'home.metrics.years' },
  },
] as const;

export const trustStatements = [
  'home.trust.item1',
  'home.trust.item2',
  'home.trust.item3',
  'home.trust.item4',
] as const;

/**
 * Real accreditations go here once the client provides documentary evidence.
 * Each needs a name, an issuing body, and ideally a verifiable registry link.
 */
export const accreditations: readonly Claim<{ nameKey: string; url?: string }>[] = [];

/* ==========================================================================
   PROGRAMS
   --------------------------------------------------------------------------
   Program names are retained because they describe the institute's core
   faculties and the client identified medical admissions as the business.
   Everything specific — awarded degree, duration, language of instruction,
   intake date, feature highlights — was invented and is withheld.

   `details.status` gates the specification rows as a group: set it to
   'verified' and fill the fields, and the rows appear in both the landing
   card and the programs page.
   ========================================================================== */

/* ==========================================================================
   PROGRAMS — REMOVED, AND WHERE THEY WENT
   ==========================================================================

   This file used to carry a hardcoded catalogue: three programs (General
   Medicine, Dentistry, Pharmacy) whose specifications were all `status:
   'pending'` because they had been invented and were withdrawn.

   The catalogue is now `public.programs`, managed at /admin/programs and read
   through the repository by the landing page, /programs, /apply and the
   partner intake. Nothing imported this array any more — the public page was
   migrated and the constant simply stayed behind, which is the worst state for
   a second source of truth to be in: dead, plausible, and one import away from
   contradicting the database.

   Two of the three names were never confirmed by any client document. The one
   that was — General Medicine, transcribed from the client's own admission
   letter — lives in the development fixtures with that provenance recorded.
   ========================================================================== */


/* ==========================================================================
   STUDENT JOURNEY
   --------------------------------------------------------------------------
   The five stages are how the service works, which the client described
   directly — so the stages themselves stand.

   The per-stage durations ("48 hours", "1–2 weeks", "2–4 weeks", "3–6 weeks")
   were invented and are withheld: a published timeline is a promise a student
   will hold you to, and an embassy appointment is not something this company
   controls. `showDurations` publishes them once real figures exist.
   ========================================================================== */

export const journeyStages = [
  { id: 1, titleKey: 'home.process.step1Title', bodyKey: 'home.process.step1Body' },
  { id: 2, titleKey: 'home.process.step2Title', bodyKey: 'home.process.step2Body' },
  { id: 3, titleKey: 'home.process.step3Title', bodyKey: 'home.process.step3Body' },
  { id: 4, titleKey: 'home.process.step4Title', bodyKey: 'home.process.step4Body' },
  { id: 5, titleKey: 'home.process.step5Title', bodyKey: 'home.process.step5Body' },
  { id: 6, titleKey: 'home.process.step6Title', bodyKey: 'home.process.step6Body' },
] as const;

export const showJourneyDurations = false;

/* ==========================================================================
   COMMITMENTS
   --------------------------------------------------------------------------
   What replaced the invented statistics band.

   These describe how the organisation chooses to operate. They are the
   company's own undertakings rather than measurements of the world, so they
   carry no verification burden — but the client should still read and confirm
   each one, because they are promises.
   ========================================================================== */

export const commitments = [
  { id: 'advisor', titleKey: 'home.commitments.c1Title', bodyKey: 'home.commitments.c1Body' },
  { id: 'documents', titleKey: 'home.commitments.c2Title', bodyKey: 'home.commitments.c2Body' },
  { id: 'verifiable', titleKey: 'home.commitments.c3Title', bodyKey: 'home.commitments.c3Body' },
  { id: 'languages', titleKey: 'home.commitments.c4Title', bodyKey: 'home.commitments.c4Body' },
] as const;

/** Compact version used in the hero strip — services, not measurements. */
export const heroServices = [
  'home.hero.service1',
  'home.hero.service2',
  'home.hero.service3',
  'home.hero.service4',
] as const;

/* ==========================================================================
   TESTIMONIALS
   --------------------------------------------------------------------------
   Three testimonials shipped in Sprint 2 with invented names, countries, years
   of study and quotes. Attributing fabricated words to a fictional student is
   the single most damaging thing that was on this site, so all three are gone.

   The section renders only when this array has entries. Each real testimonial
   needs the student's written consent to publish, and consent should be
   recorded in `consentReference` before anything appears.
   ========================================================================== */

export type Testimonial = {
  id: string;
  quote: string;
  name: string;
  country: string;
  detail: string;
  /** Where the signed consent is filed. Required before publishing. */
  consentReference: string;
};

export const testimonials: readonly Claim<Testimonial>[] = [];

/* ==========================================================================
   PARTNER PORTAL
   --------------------------------------------------------------------------
   The previous copy claimed "row-level security scopes every query to your
   agency". That is a description of software that has not been built yet —
   a security guarantee is not something to promise ahead of implementation.
   Rewritten to describe intent rather than an existing mechanism.
   ========================================================================== */

export const partnerBenefits = [
  { id: 'isolation', titleKey: 'home.partners.b1Title', bodyKey: 'home.partners.b1Body', icon: 'shield' },
  { id: 'documents', titleKey: 'home.partners.b2Title', bodyKey: 'home.partners.b2Body', icon: 'files' },
  { id: 'timeline', titleKey: 'home.partners.b3Title', bodyKey: 'home.partners.b3Body', icon: 'activity' },
] as const;

/* ==========================================================================
   OTHER SECTION CONTENT
   ========================================================================== */

export const valueProps = [
  {
    id: 'mandate',
    titleKey: 'home.why.item1Title',
    bodyKey: 'home.why.item1Body',
    icon: 'compass',
    span: 'lg:col-span-7',
    feature: true,
  },
  {
    id: 'verify',
    titleKey: 'home.why.item2Title',
    bodyKey: 'home.why.item2Body',
    icon: 'files',
    span: 'lg:col-span-5',
  },
  {
    id: 'timeline',
    titleKey: 'home.why.item3Title',
    bodyKey: 'home.why.item3Body',
    icon: 'visa',
    span: 'lg:col-span-5',
  },
  {
    id: 'travel',
    titleKey: 'home.why.item4Title',
    bodyKey: 'home.why.item4Body',
    icon: 'plane',
    span: 'lg:col-span-7',
  },
  {
    id: 'scholarships',
    titleKey: 'home.why.item5Title',
    bodyKey: 'home.why.item5Body',
    icon: 'award',
    span: 'lg:col-span-12',
  },
] as const;

export const mandatePoints = [
  { id: 1, titleKey: 'home.representative.point1Title', bodyKey: 'home.representative.point1Body' },
  { id: 2, titleKey: 'home.representative.point2Title', bodyKey: 'home.representative.point2Body' },
  { id: 3, titleKey: 'home.representative.point3Title', bodyKey: 'home.representative.point3Body' },
] as const;

export const faqKeys = ['1', '2', '3', '4', '5', '6'] as const;

/* ==========================================================================
   THE DESTINATIONS
   --------------------------------------------------------------------------
   Six cities, in the order the agency itself lists them.

   `native` is the city's name in Chinese and `landmarkKey` points at the one
   thing a student already recognises about the place — which is the whole job
   of this band. A prospective student choosing between six unfamiliar Chinese
   cities has nothing to hold on to; "the Great Wall" and "the giant panda base"
   give them a first handhold, and the agency's own site uses exactly these.

   `tone` is the card's wash. They are deliberately not all the brand wine: six
   identical cards read as a table, and the point of this band is that the six
   places are different from one another.
   ========================================================================== */

export const destinations = [
  { id: 'wuhan', native: '武汉', emoji: '🌸', tone: 'from-[#3d2a1a] to-[#1f1410]' },
  { id: 'shanghai', native: '上海', emoji: '🗼', tone: 'from-[#16304d] to-[#0d1a2b]' },
  { id: 'beijing', native: '北京', emoji: '🏯', tone: 'from-[#4a1026] to-[#2a0913]' },
  { id: 'guangzhou', native: '广州', emoji: '🌴', tone: 'from-[#123244] to-[#0a1a24]' },
  { id: 'xian', native: '西安', emoji: '🏺', tone: 'from-[#3d3510] to-[#1f1c08]' },
  { id: 'chengdu', native: '成都', emoji: '🐼', tone: 'from-[#13351f] to-[#0a1c11]' },
] as const;

export type Destination = (typeof destinations)[number];
