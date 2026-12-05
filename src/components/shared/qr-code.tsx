import qrcode from 'qrcode-generator';
import { cn } from '@/lib/utils';

/**
 * QR CODE
 *
 * Rendered as inline SVG on the server: no canvas, no client JavaScript, no
 * network request, and it prints at any size without going fuzzy — which
 * matters because this ends up on a paper letter.
 *
 * WHAT IT ENCODES
 * A verification URL and nothing else:
 *     https://…/verify/K7M2QRXP4T9N
 *
 * The reference is an opaque random string. It is not the student's id, not
 * the letter's database id, and carries no personal data — so photographing
 * the QR reveals nothing that the person holding the letter does not already
 * have. Everything meaningful lives behind the lookup, which returns only the
 * fields a verifier needs.
 *
 * Error-correction level M (~15% recoverable) is the right trade for print:
 * high enough to survive a fold or a coffee ring, low enough to keep the
 * module count down so it stays scannable when reproduced small.
 */
export function QrCode({
  value,
  size = 160,
  className,
  title,
}: {
  value: string;
  /** Rendered size in px. The SVG scales cleanly to any of them. */
  size?: number;
  className?: string;
  title: string;
}) {
  const qr = qrcode(0, 'M'); // 0 = auto-select the smallest version that fits
  qr.addData(value);
  qr.make();

  const count = qr.getModuleCount();
  const quiet = 2; // quiet zone, in modules — required by the spec to scan
  const total = count + quiet * 2;

  // One path for every dark module. A single path element keeps the DOM small
  // and the SVG easy to embed in a future PDF.
  let path = '';
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (qr.isDark(row, col)) {
        path += `M${col + quiet} ${row + quiet}h1v1h-1z`;
      }
    }
  }

  return (
    <svg
      role="img"
      aria-label={title}
      viewBox={`0 0 ${total} ${total}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className={cn('block', className)}
    >
      <title>{title}</title>
      {/* White quiet zone is part of the spec, not decoration — without it
          scanners fail against a dark background. */}
      <rect width={total} height={total} fill="#FFFFFF" />
      <path d={path} fill="#0B3A6F" />
    </svg>
  );
}
