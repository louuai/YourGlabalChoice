# Your Choice Global — Platform Foundation (Phase 1)

Production-ready foundation for the Your Choice Global platform: a public marketing
site, an internal admissions CRM (Admin), and a scoped Partner Agency dashboard —
built as one Next.js application with three distinct layouts.

**Phase 1 delivers architecture, design system and UI only.** No business logic,
no database writes, no auth enforcement beyond the middleware skeleton.

---

## Stack

| Concern | Choice |
| --- | --- |
| Framework | Next.js 15 (App Router, RSC, Turbopack-ready) |
| Language | TypeScript (strict, `noUncheckedIndexedAccess`) |
| Styling | Tailwind CSS v4 (CSS-first `@theme`, no JS config) |
| Components | shadcn/ui conventions on Radix primitives (vendored, not installed) |
| Motion | Framer Motion + Lenis |
| Forms | React Hook Form + Zod |
| i18n | next-intl — `en`, `fr`, `ar` (with RTL) |
| Backend | Supabase (Auth, Postgres, Storage) — clients wired, schema pending |

---

## Getting started

```bash
npm install
cp .env.example .env.local   # fill in Supabase keys (optional in Phase 1)
npm run dev
```

Open http://localhost:3000.

### Demo mode (Phase 1)

With no Supabase credentials there is nobody to authenticate, so the app starts
in **demo mode**: `/admin` and `/partner` open directly, backed by labelled demo
identities, and a banner says so on every dashboard page.

| Dashboard | URL | Identity |
| --- | --- | --- |
| Admin | http://localhost:3000/admin | Admissions Office — `admin@yourchoiceglobal.com` |
| Partner | http://localhost:3000/partner | Horizon Study Agency — `agency@example.com` |

Demo mode is defined in `src/config/demo.ts` and switches itself off as soon as
`NEXT_PUBLIC_SUPABASE_URL` is set, because staging and production always define
it — it cannot follow you to a deployed environment. Force it off early with
`NEXT_PUBLIC_DISABLE_DEMO=true`.

Its three usages (`middleware.ts`, `lib/session.ts`, `components/dashboard/demo-banner.tsx`)
are the only things to delete when real auth lands in Phase 2.

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # eslint (flat config)
npm run build       # production build
```

---

## Architecture

```
src/
├── app/
│   ├── [locale]/
│   │   ├── (public)/        # marketing surface — Lenis, sticky header, footer
│   │   ├── (auth)/          # split-screen sign-in / sign-up
│   │   ├── admin/           # admissions CRM shell
│   │   └── partner/         # agency shell
│   ├── sitemap.ts robots.ts manifest.ts
│   └── globals.css          # design tokens live here
├── components/
│   ├── ui/                  # primitives — no domain knowledge
│   ├── motion/              # Reveal, Stagger, CountUp, ImageReveal, …
│   ├── layout/              # headers, footers, dashboard shell, nav
│   ├── dashboard/           # metric card, empty state, stage badge
│   └── shared/              # Container, Section, SectionHeading, Logo, Stat
├── features/                # vertical slices
│   ├── marketing/           # landing sections + presentational content
│   ├── students/ applications/ documents/ agencies/ letters/
│   ├── auth/ contact/       # each: components/ schemas/ types/
├── config/                  # site, navigation, routes, icons
├── lib/                     # utils, seo, motion, validation, supabase/
├── hooks/ providers/ types/ i18n/
└── middleware.ts            # locale negotiation + session refresh + guards
```

### Why features, not pages

Every domain owns its `types`, `schemas` and `components`. A page is a thin
composition layer. Adding "scholarships" in Phase 2 means adding one folder —
not touching seven shared files.

---

## Design system

All design decisions live in `src/app/globals.css`, in two layers:

1. **Brand scales** (`@theme`) — `navy-50…950`, `azure-50…950`, `gold-50…950`,
   the type ramp, shadows, easings and spacing. Authored in OKLCH so every step
   is perceptually even, which is what stops large flat areas from banding.
2. **Semantic tokens** (`:root` / `.dark`) — `--primary`, `--accent`, `--gold`,
   `--muted-foreground`, `--sidebar`, `--glass-bg`. Components only ever
   reference these.

Re-theming the entire product is an edit to the semantic block. Nothing else.

### Palette

| Role | Token | Value | Used for |
| --- | --- | --- | --- |
| Identity | `--primary` | `#0B3A6F` | Headlines, primary actions, dark surfaces |
| Interaction | `--accent` | `#2563EB` | Links, focus rings, active states, data |
| Prestige | `--gold` | `#D4AF37` | Seals, eyebrow rules, one word in a headline |
| Ground | `--background` | `#FFFFFF` | Page |
| Recessed | `--surface-sunken` | `#F8FAFC` | Alternating bands |
| Text | `--foreground` | `#111827` | Body |

Gold is deliberately scarce. It appears on the eyebrow rule, the emphasised
word in a headline, the mandate seal and the newsletter button — nowhere else.
Used more widely it stops reading as prestige and starts reading as decoration.

**Dark mode is fully defined but disabled.** `ThemeProvider` ships with
`forcedTheme="light"`; remove that line and set `enableSystem` to turn it on.
No component changes required.

### Typography

Inter carries everything — UI, body and display — set very tight at large sizes
(`--text-display-*` re-tracks per step). The hero step is clamped against
**both** axes — `clamp(2.5rem, min(5.2vw, 9vh), 5rem)` — because viewport height
is the real constraint for anything that has to share the first screen. A
width-only clamp resolved to ~112px on a 1366×768 laptop and pushed the
subtitle and both CTAs below the fold. Instrument Serif appears *italic only*,
one or two words at a time, via the `accent-serif` utility. That single contrast
carries the premium register without turning the site into a brochure.

Arabic swaps the whole stack to Noto Sans Arabic and resets the negative
tracking, which would otherwise break letter joining.

### Custom utilities

`container-content`, `section-y`, `accent-serif`, `glass`, `glass-panel`,
`glass-dark`, `frame`, `frame-tint`, `spotlight`, `text-gradient-navy`,
`text-gradient-gold`, `text-gradient-light`, `bg-mesh-light`, `bg-mesh-dark`,
`bg-grid-hairline`, `bg-grid-dark`, `bg-grain`, `rule-gold`, `edge-light`,
`mask-fade-b/t/x`, `mask-radial-soft`, `no-scrollbar`.

`frame` is the one to know: every photographic container uses it, so images get
a consistent radius and inner hairline and never float unanchored on white.

## Imagery

Every image is referenced through `src/config/media.ts` — no component
hardcodes a path. The current files are generated brand surfaces
(`tools/generate-placeholders.py`): deep navy fields with one azure light, one
restrained gold accent, film grain and a vignette. They are intentionally quiet
so the glass panels and type carry the page.

**Replacing them requires no layout changes.** Each entry carries the aspect
ratio its container is built around and a `brief` describing what the real
photograph should show. Drop files with the same names into `/public/images`,
or point the manifest elsewhere.

```bash
python tools/generate-placeholders.py   # re-render the surfaces
```

### The hero video

The hero frame plays the campus film on a silent loop, defined in the `video`
export of `src/config/media.ts` and rendered by
`src/components/shared/video-frame.tsx`.

| File | Size | Notes |
| --- | --- | --- |
| `public/media/campus-loop.mp4` | 2.3 MB | H.264 High / yuv420p / level 4.0, CRF 30, `+faststart`, no audio track |
| `public/media/campus-film-poster.jpg` | 60 kB | Frame from 2.5s — carries LCP |

Re-encoded from the original 4.3 MB export. The source is 848×478, i.e.
**16:9**, and the hero frame is built from that ratio — if you replace the file
at a different aspect, update `ratio` in the manifest at the same time or the
frame will letterbox.

`VideoFrame` is muted, looping and `playsInline`, because every browser blocks
autoplay with sound and iOS blocks it entirely without `playsInline`. There are
**no controls**: the film is atmosphere, not media to operate, so the audio
track is stripped from the file rather than merely muted. Playback pauses when
scrolled out of view, and `prefers-reduced-motion` gets the poster only.

Pass `priority={false}` to drop from `preload="auto"` to metadata-only if you
would rather not spend 2.3 MB on first paint.

**If you re-encode, write to a new filename.** Overwriting a video while
`next dev` is serving it gets a partial response cached by the browser, which
plays back as green tearing and survives a normal refresh.

## Motion

Shared timing language in `src/lib/motion.ts` — components never invent their
own easing. Primitives in `src/components/motion/`:

| Component | Role |
| --- | --- |
| `Reveal` | Scroll reveal — direction, delay, optional blur |
| `Stagger` / `StaggerItem` | Sequenced children |
| `TextReveal` | Per-word headline reveal, full string kept in the a11y tree |
| `CountUp` | Writes to the DOM node directly — no re-renders |
| `ImageReveal` | Curtain wipe with a settling scale |
| `MeshBackground` | Drifting colour field, transform-only |
| `Parallax` / `Floating` | Scroll and ambient drift |
| `Magnetic` / `Tilt` | Pointer micro-interactions, deliberately restrained |
| `Spotlight` | Cursor-follow highlight via CSS vars, no React state |
| `DrawLine` | Scroll-driven progress rule — the journey spine |
| `Marquee` | Seamless loop, pauses on hover |
| `ScrollProgress` / `ScrollCue` | Page progress and hero invitation |

Lenis is mounted **only on the public layout** — the dashboards keep native
scrolling, which behaves better with long tables and inputs. Every entrance
animation is disabled under `prefers-reduced-motion`.

## Internationalisation

- Locales: `en` (default), `fr`, `ar`. Prefix strategy: `as-needed`.
- `ar` sets `dir="rtl"` on `<html>` and swaps the font stack.
- Layouts use **logical properties** (`ps-`, `me-`, `start-`, `end-`) throughout,
  so RTL needs no per-component overrides. Directional icons use `rtl:rotate-180`.
- Navigation config stores message *keys*, never literal strings.
- Message files are key-parity checked across all three locales.

---

## Supabase

| File | Role |
| --- | --- |
| `lib/supabase/client.ts` | Browser client (Client Components) |
| `lib/supabase/server.ts` | Per-request server client bound to the cookie jar |
| `lib/supabase/middleware.ts` | Session refresh inside `middleware.ts` |
| `lib/supabase/queries.ts` | `getSessionUser()` — `cache()`-deduped per render |
| `types/database.ts` | Replace with `supabase gen types typescript` output |

Route protection lives in `src/middleware.ts` and reads `config/routes.ts`.

---

## SEO

`lib/seo.ts` centralises metadata: canonical URLs, hreflang alternates for all
three locales, Open Graph, Twitter cards, and JSON-LD builders
(`EducationalOrganization`, `FAQPage`, `BreadcrumbList`). `sitemap.ts` emits every
public route × locale with language alternates; dashboards and auth are `noindex`.

---

## Landing page structure

The section order is the argument, and it is deliberate — see the comment in
`src/app/[locale]/(public)/page.tsx`. Tone alternates light → sunken → light and
breaks to full navy exactly twice (Metrics, CTA), which is what gives the scroll
its rhythm.

`Hero · TrustBar · Representative · Why · Journey · Metrics · Programs ·
Campus · Testimonials · Partners · FAQ · CTA`

## What Phase 2 adds

1. Supabase schema + RLS (agency-scoped row isolation) → regenerate `database.ts`,
   then delete demo mode (`config/demo.ts` and its three usages).
2. Server Actions behind the existing Zod schemas — the forms already validate.
3. Application wizard at `/apply` (route + step scaffolding exist).
4. Admission letter PDF generation + QR verification lookup at `/verify`.
5. Document upload to Supabase Storage using `documentUploadSchema`.
6. Real data in the dashboards, replacing `EmptyState` placeholders.

## Notes

- Images in `public/images` are generated brand-tinted placeholders. Swap them for
  real photography; dimensions and aspect ratios are already set on each usage.
- Legal pages are stubs pending counsel review.
