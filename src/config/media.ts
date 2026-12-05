/**
 * MEDIA MANIFEST
 *
 * Every image in the product is referenced through this file — no component
 * ever hardcodes a path. That is the whole point: when the client's real
 * photography arrives (campus, laboratories, student life, the signed
 * representation mandate), swapping it in is an edit here, or simply dropping
 * files with the same names into /public/images. No layout changes, no
 * component changes.
 *
 * `ratio` is the aspect the container is built around. Keep replacements at or
 * near it — the frames crop with object-cover, so anything close will sit
 * correctly, and anything far off will crop badly.
 *
 * The current files are generated brand surfaces (see tools/generate-placeholders.py):
 * deep navy fields with a single azure light and a restrained gold accent.
 * They are intentionally quiet so the glass panels and type carry the page.
 */

export type MediaAsset = {
  src: string;
  /** Intrinsic width/height of the file — required by next/image. */
  width: number;
  height: number;
  /** The aspect ratio its container is designed around. */
  ratio: string;
  /** What the real photograph should show once it replaces this surface. */
  brief: string;
};

export const media = {
  hero: {
    src: '/images/hero-portrait.jpg',
    width: 1200,
    height: 1500,
    ratio: '4/5',
    brief: 'Portrait of a student on campus, or the institute façade at golden hour.',
  },
  campus: {
    src: '/images/campus.jpg',
    width: 1600,
    height: 900,
    ratio: '16/9',
    brief: 'Wide establishing shot of the Bukhara campus.',
  },
  laboratory: {
    src: '/images/laboratory.jpg',
    width: 1100,
    height: 1100,
    ratio: '1/1',
    brief: 'Students at work in an anatomy or biochemistry laboratory.',
  },
  library: {
    src: '/images/library.jpg',
    width: 900,
    height: 1200,
    ratio: '3/4',
    brief: 'Library interior, warm reading light, students studying.',
  },
  students: {
    src: '/images/students.jpg',
    width: 1200,
    height: 900,
    ratio: '4/3',
    brief: 'International students together — the diversity of the cohort.',
  },
  lecture: {
    src: '/images/lecture.jpg',
    width: 1200,
    height: 800,
    ratio: '3/2',
    brief: 'Lecture theatre mid-session, seen from the back tiers.',
  },
  mandate: {
    src: '/images/image1.jpg',
    width: 1000,
    height: 1250,
    ratio: '4/5',
    brief: 'The signed representation agreement, or the institute seal, shot close.',
  },

  /* ------------------------------------------------------------------------
     THE CLIENT'S OWN PHOTOGRAPHS
     ------------------------------------------------------------------------
     Real photographs, supplied by the client, used by the campus gallery on
     the landing page. They are kept as SEPARATE entries rather than
     overwriting `campus` / `laboratory` / `students`, because those three ids
     are still the placeholder surfaces other sections use — repointing them
     would have silently changed a picture on a page nobody asked about.

     `width` / `height` are the files' true pixel dimensions, read from the
     files themselves rather than assumed.
     ---------------------------------------------------------------------- */

  /**
   * The cohort with teaching staff. Portrait, which is why it takes the tall
   * cell in the gallery.
   *
   * NOTE — this file is only 351 × 569 pixels. The tall cell renders it around
   * twice that wide, so it will look soft next to the other two. A larger
   * original of the same photograph drops straight in with no code change.
   */
  cohort: {
    src: '/media/1.jpg',
    width: 351,
    height: 569,
    ratio: '3/4',
    brief: 'Students and teaching staff — the client’s own photograph.',
  },

  /** The institute building, with the cohort gathered on its steps. */
  institute: {
    src: '/media/2.jpg',
    width: 1077,
    height: 783,
    ratio: '4/3',
    brief: 'Bukhara State Medical Institute — the client’s own photograph.',
  },

  /** Clinical and surgical training. */
  clinical: {
    src: '/media/33.jpg',
    width: 1267,
    height: 950,
    ratio: '4/3',
    brief: 'Clinical and surgical training — the client’s own photograph.',
  },

  /**
   * The "bridge between Carthage and China" panel.
   *
   * Portrait 9/16, like the hero film — it is a social-format mood board, not a
   * landscape photograph, so the frame around it is built at 9/16 rather than
   * cropping it to the 4/5 the previous image used. Cropping this one to 4/5
   * would cut the top and bottom rows off the collage, which is most of it.
   */
  bridge: {
    src: '/media/4.jpg',
    width: 675,
    height: 1200,
    ratio: '9/16',
    brief: 'Study-in-China mood board — the client’s own image.',
  },
} as const satisfies Record<string, MediaAsset>;

export type MediaKey = keyof typeof media;

/** Ordered set used by the campus gallery. */
export const galleryOrder: MediaKey[] = ['campus', 'laboratory', 'students', 'library'];

/**
 * VIDEO
 *
 * The hero frame plays the agency's own film on a loop.
 *
 * IT IS PORTRAIT, AND THAT IS A LAYOUT FACT, NOT A DETAIL. The file is
 * 720 × 1280 — the shape a phone shoots, and the shape the agency's social
 * video is cut in. `ratio` below is what the hero frame is built from, so
 * changing the file and this value must happen together: a 9/16 clip inside a
 * 16/9 frame is letterboxed with black bars down both sides, which is the
 * single most common way a hero video is shipped looking broken.
 *
 * The poster is a real frame from 1.2s in, so first paint already shows the
 * campus rather than a black rectangle. It is also what carries LCP.
 *
 * Single MP4 on purpose — H.264 is universally supported, and one file is one
 * thing that can go wrong. No audio track: the frame has no controls, so there
 * would be nothing to unmute and no reason to ship the bytes.
 *
 * NOTE ON FILENAMES — these are versioned on purpose. An earlier pair was
 * overwritten while `next dev` was serving them, browsers cached the partial
 * response, and the hero played back as green tearing. If you re-encode, write
 * to a new filename rather than trusting a hard refresh.
 */
export const video = {
  campus: {
    mp4: '/media/3.mp4',
    poster: '/media/3-poster.jpg',
    width: 720,
    height: 1280,
    /** 720 / 1280 = 0.5625 — portrait, the shape a phone shoots. */
    ratio: '9/16',
    durationSeconds: 8.6,
  },
} as const;
