/**
 * @deprecated Sprint 2.1 moved all marketing content into `src/config/content.ts`,
 * where every factual claim now carries a verification status. This module is
 * kept only so older import paths keep resolving.
 *
 * Import from `@/config/content` in new code.
 */
export {
  statistics,
  journeyStages,
  commitments,
  heroServices,
  testimonials,
  partnerBenefits,
  valueProps,
  mandatePoints,
  trustStatements,
  faqKeys,
  published,
  isPublishable,
  showJourneyDurations,
} from '@/config/content';

export type {
  Claim,
  ClaimStatus,
  StatFigure,
  Testimonial,
} from '@/config/content';
