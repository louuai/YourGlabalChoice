# Information required from the client

Sprint 2.1 removed every claim on the website that could not be substantiated.
This is the list of what was removed and what is needed to put it back.

Nothing here blocks Sprint 3. The site is coherent and honest without any of
it — these are additions that would make it more persuasive, not repairs.

**How to supply it:** answer the questions below and the values go into
`src/config/content.ts`. Each entry has a `status` field; changing `'pending'`
to `'verified'` makes the corresponding section appear. No layout or component
work is involved.

---

## 1. Statistics — currently hidden

The statistics band does not render at all right now. Six figures were invented
during design and have been removed.

| Figure | What is needed |
| --- | --- |
| Students placed | The real number, and the period it covers ("since 2019", "in 2025") |
| Countries represented | Number of nationalities in the current cohort |
| Partner agencies | Count of agencies under active **written** agreement |
| Acceptance rate | Only publishable with a stated denominator — applications submitted vs. offers issued. Without that definition it should stay off the site |
| Admission letters issued | The number, and over what period |
| Years representing the institute | The year the representation agreement began |

A figure you cannot evidence in a spreadsheet should stay `pending`. One
challenged statistic costs more than all six gain.

---

## 2. Accreditations — removed entirely

The trust strip previously displayed:

- "World Directory of Medical Schools"
- "Ministry of Higher Education, Uzbekistan"
- "ECFMG-eligible institution"
- "State-accredited medical faculty"

None was verified. Each implies a certification that a student, an embassy or a
medical council can check — and each would be checked.

They have been replaced with statements about what the organisation does, which
imply no third-party endorsement.

**To publish real ones**, for each accreditation provide: the exact name, the
issuing body, and ideally a public registry URL where it can be confirmed. They
go into the `accreditations` array in `src/config/content.ts`.

---

## 3. Programs — names shown, specifications hidden

Program names (General Medicine, Dentistry, Pharmacy) are displayed. Everything
specific is withheld because it was invented:

- Awarded degree (the site previously claimed MD, DDS, BPharm)
- Duration in years (previously 6, 5, 5)
- Language of instruction
- Intake dates (previously "September 2026")
- Feature highlights ("Clinical rotations from year 3", etc.)

**Please confirm, per program:** the exact degree awarded, official duration,
language of instruction, and the current intake dates.

Also confirm the program list itself is correct and complete.

---

## 4. Student journey — stages shown, durations hidden

The five stages are correct as described. The per-stage durations were invented
and removed: "Free · 48 hours", "1–2 weeks", "2–4 weeks", "3–6 weeks".

A published timeline is a promise students will hold you to, and some steps —
a consular appointment in particular — are not within your control.

**If you want them back:** provide realistic ranges you are willing to commit
to, and set `showJourneyDurations` to `true`.

---

## 5. Testimonials — removed entirely

Three testimonials shipped with invented names, countries, years of study and
quotes. Fabricated words attributed to a student who does not exist was the most
damaging thing on the site.

**To publish real ones**, each needs: the student's own words, their name (or an
agreed initial), country, year and program — and **written consent to publish**,
recorded in the `consentReference` field.

The section layout is intact and returns automatically once entries exist.

---

## 6. Contact details

| Field | Status |
| --- | --- |
| Email | `admissions@yourchoiceglobal.com` — **confirm this is monitored** |
| Phone | Hidden. The value was `+998 00 000 0000`, placeholder digits |
| WhatsApp | Not set |
| Address | "Bukhara, Uzbekistan" — a full street address would be better |

A placeholder phone number on an admissions site is worse than no phone number,
so unpublished rows are filtered out rather than shown with dummy digits.

---

## 7. Social profiles

All five entries held bare domain roots (`https://instagram.com/`) which would
have shipped as broken links. They are suppressed, and the footer omits the row.

**Provide the real profile URLs** for any accounts that exist. Ones you do not
have can stay empty — the row adapts.

---

## 8. Other claims to confirm

These are still on the site and are the client's own statements. They should be
confirmed rather than assumed:

- **"Official representative of Bukhara State Medical Institute"** — the central
  claim of the business. Confirm a signed, current agreement exists.
- **"Signed representation mandate"**, and that a student may ask to see it.
- **"Advisors work in English, French and Arabic"** — confirm all three are
  genuinely staffed.
- **"A named advisor owns your file"** — confirm this is how you operate.
- **QR-verifiable admission letters** — this is described as existing. It is not
  built yet (Sprint 3+). Either confirm the intent, or soften the wording until
  it ships.
- **Removed and needs a decision:** "No agency fees for direct applicants" was
  on the hero. Confirm the fee policy and it can return.

---

## 9. Photography

The site currently uses generated navy brand surfaces. They are deliberate and
presentable, but they are not photographs.

Wanted, at the ratios listed in `src/config/media.ts`:

- Campus exterior (16:9)
- Laboratory / teaching space (1:1)
- Student life (4:3)
- Library or study space (3:4)
- The signed representation mandate or institute seal (4:5)

Replacing them is a file swap. No layout changes.
