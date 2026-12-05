import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import type { Locale } from '@/i18n/routing';
import { buildMetadata } from '@/lib/seo';
import {
  CtaSection,
  DestinationsSection,
  FaqSection,
  Hero,
  JourneySection,
  RepresentativeSection,
  TrustBar,
  WhySection,
} from '@/features/marketing/components';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return buildMetadata({ locale, path: '/' });
}

/**
 * RENDERED PER REQUEST, because `ProgramsSection` reads the live catalogue.
 *
 * `/programs` and `/apply` — the other two screens fed by that table — were
 * already dynamic; this one was not, so withdrawing a program left a cached
 * landing page still advertising it until something happened to invalidate the
 * route. That invalidation went through `revalidatePath`, which in this
 * deployment makes a Server Action's own POST return 503 (measured — see
 * `lib/data/revalidate.ts`). Depending on a mechanism that fails is worse than
 * not depending on it.
 *
 * THE COST IS ONE QUERY. Everything else on this page is static content and
 * translations; the catalogue read is a single indexed select on a table with a
 * handful of rows. A marketing page that is occasionally wrong about what is on
 * sale is more expensive than that.
 */
export const dynamic = 'force-dynamic';

/**
 * LANDING PAGE
 *
 * The order is the argument, and it is deliberate:
 *
 *   Hero            — the claim, with proof already visible above the fold
 *   TrustBar        — third parties, before we say anything about ourselves
 *   Representative  — the one differentiator: we are the official channel
 *   Why             — what that mandate actually buys the student
 *   Journey         — how it works, so the promise becomes concrete
 *   Commitments     — what we undertake, landing after the process it describes
 *   Metrics         — real figures, self-hiding until the client verifies any
 * Six bands, in the order the agency's own site uses them:
 *
 *   Hero            — who we are, and the four figures
 *   Trust bar       — what we actually do
 *   Bridge          — Carthage to China, and the four reasons
 *   Services        — the five things we hand over
 *   Destinations    — the six cities, the first thing a student can picture
 *   Journey         — the six steps, so nobody wonders what happens next
 *   FAQ             — the remaining objections
 *   CTA             — one question
 *
 * SIX SECTIONS WERE REMOVED FROM THIS PAGE and none were deleted from the
 * repository: Commitments, Metrics, Programs, Campus, Testimonials and
 * Partners still exist, still translate, and are one import away from coming
 * back. They came out because every one of them made a claim belonging to the
 * previous client — a representation mandate, a tuition table, photographs of
 * a campus in Uzbekistan — and a page that says those things about this agency
 * would be inventing them.
 *
 * Tone alternates light → sunken → light and breaks to full navy exactly twice
 * (Commitments, CTA), which is what gives the scroll its rhythm.
 */
export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <>
      <Hero />
      <TrustBar />
      <RepresentativeSection />
      <WhySection />
      <DestinationsSection />
      <JourneySection />
      <FaqSection />
      <CtaSection />
    </>
  );
}
