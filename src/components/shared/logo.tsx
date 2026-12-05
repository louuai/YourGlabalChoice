import Image from 'next/image';
import { cn } from '@/lib/utils';
import { siteConfig } from '@/config/site';

/**
 * THE BRAND MARK — SINCARTAGINA
 *
 * A Carthaginian ship whose prow is a Chinese dragon, a Tanit symbol on the
 * sail, and the motto `A CARTHAGINE AD VIA SERICA` on the scroll beneath. The
 * whole proposition of the agency is in the drawing, which is why the mark is
 * never cropped to an icon: cut the ship out and you lose the sentence.
 *
 * ONE FILE, ALWAYS ON ITS OWN GROUND
 *
 * The artwork is wine ink on cream. On a wine header it would disappear, so
 * there is no "white silhouette" variant — recolouring a client's mark is not
 * ours to do. Instead `tone="inverse"` sets the mark on the small cream tile
 * the agency's own header uses. One file, and it is always legible.
 *
 * WHERE THIS FILE CAME FROM, AND WHY IT SHOULD BE REPLACED
 *
 * It was recovered from a screenshot of the agency's live site — the largest
 * copy available there, upscaled. It is soft at large sizes and it carries no
 * transparency. ASK THE CLIENT FOR THE ORIGINAL: a transparent PNG at 1024px
 * or, better, the vector. Drop it in at the same three paths and nothing else
 * changes.
 *
 * WHY next/image RATHER THAN <img>
 *
 * Sizing, format negotiation and the priority hint on the header instance,
 * which is above the fold on every page.
 */
const ASPECT = 776 / 672;

export function LogoMark({
  className,
  tone = 'default',
}: {
  className?: string;
  tone?: 'default' | 'inverse';
}) {
  // Height-driven: callers size logos by height (`size-9`, `h-8`), and the
  // width follows the artwork's own ratio so it never distorts.
  return (
    <Image
      src="/images/brand/logo-full.png"
      alt=""
      aria-hidden
      width={776}
      height={672}
      className={cn(
        'h-9 w-auto shrink-0 object-contain',
        // On a dark header the mark rides its own cream tile — see the note
        // above on why there is no recoloured variant.
        tone === 'inverse' && 'rounded-md bg-sand-50 p-0.5',
        className,
      )}
      priority
    />
  );
}

export function Logo({
  className,
  showWordmark = true,
  tone = 'default',
}: {
  className?: string;
  /**
   * The artwork already contains the wordmark, so this no longer adds text —
   * it only controls whether the accessible name is exposed. Kept so existing
   * call sites keep working.
   */
  showWordmark?: boolean;
  tone?: 'default' | 'inverse';
}) {
  return (
    <span className={cn('inline-flex items-center', className)}>
      <Image
        src="/images/brand/logo-full.png"
        alt={showWordmark ? `${siteConfig.name} — ${siteConfig.motto}` : ''}
        aria-hidden={showWordmark ? undefined : true}
        width={776}
        height={672}
        sizes="(max-width: 768px) 120px, 150px"
        className={cn(
          'h-10 w-auto object-contain md:h-11',
          tone === 'inverse' && 'rounded-md bg-sand-50 p-0.5',
        )}
        priority
      />
    </span>
  );
}

export { ASPECT as logoAspectRatio };
