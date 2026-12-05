import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: '*.supabase.co' },
    ],
  },
  experimental: {
    optimizePackageImports: ['lucide-react', 'framer-motion'],
    /**
     * SERVER ACTION BODY SIZE
     *
     * Next.js caps Server Action bodies at 1 MB by default, and the whole body
     * is buffered in the server process before the action runs. That default
     * is right for forms; it is far too small for this product, where three
     * uploads travel with a single submission:
     *
     *   · the student intake — up to six documents at 10 MB each, matching the
     *     `student-documents` bucket's own `file_size_limit`
     *   · the returned signed admission letter — up to 20 MB
     *   · a program illustration — up to 5 MB
     *
     * Six documents at the per-file ceiling is 60 MB, so the limit is set just
     * above that. It is derived from `INTAKE_MAX_BYTES × the largest
     * requirement set`, not picked as a round number — if either changes, this
     * has to change with it.
     *
     * THE REAL FIX, LATER: have the browser upload straight to Storage with a
     * signed upload URL and send only metadata through the action. Then the
     * body is a few hundred bytes and nothing is buffered server-side. That
     * needs an upload-token endpoint and anon storage policies, which is a
     * slice of its own; raising the limit is the correct interim step and not
     * a workaround for a bug.
     */
    serverActions: {
      bodySizeLimit: '64mb',
    },
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
