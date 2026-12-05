'use client';

import { useMemo, useRef, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleAlert,
  FileCheck2,
  Paperclip,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Combobox, type ComboboxOption } from '@/components/ui/combobox';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { countriesForLocale, countryName } from '@/config/countries';
import { cn } from '@/lib/utils';
import {
  INTAKE_MAX_BYTES,
  INTAKE_MAX_TOTAL_BYTES,
  INTAKE_MIME_TYPES,
  educationBackgrounds,
  intakePersonalSchema,
  intakeProgramSchema,
  missingMandatory,
  requirementsFor,
} from '../intake';
import { submitApplication } from '../server/intake-actions';
import type { ActionResult, DocumentKind, EducationBackground } from '@/types';

/**
 * THE STUDENT APPLICATION
 * =======================
 *
 * Four steps, one submission. The student is a stranger on a phone who has
 * never seen this product, so the wizard is deliberately plain: one question
 * per idea, validation on the step they are standing on, and nothing hidden
 * behind a disclosure.
 *
 * THE DOCUMENT LIST IS NOT WRITTEN HERE
 *
 * `requirementsFor(background)` filters `DOSSIER_REQUIREMENTS` — the same list
 * the admin checklist, the completeness count and the admission gate read.
 * Choosing "transfer" adds the transcript and the university records because
 * the domain says so, not because this component has a branch. That is the
 * single most important thing about this file: a student who uploads
 * everything they were shown has, by construction, a dossier the admin will
 * also see as complete.
 *
 * VALIDATION IS THE SAME SCHEMA THE SERVER RUNS
 *
 * `intakePersonalSchema` and `intakeProgramSchema` are imported, not
 * reimplemented. The form is a courtesy that saves a round trip; the Server
 * Action is the control.
 *
 * WHAT THIS DOES NOT DO
 *
 * It does not report upload progress per file. The submission is one request,
 * so there is one pending state, and a per-file progress bar would be an
 * animation rather than information.
 *
 * TWO CALLERS, ONE WIZARD
 * =======================
 *
 * A prospective student fills this in on `/apply`; a partner agency fills the
 * SAME form in on `/partner/students/new`, on behalf of a student who is not
 * at the keyboard. They are the same act — a person entering an application —
 * and the moment they became two components they would start to disagree about
 * what an application is: a field added for one, a requirement relaxed for the
 * other, and an admin holding two dossiers that were never the same shape.
 *
 * So the difference is three props and nothing else:
 *
 *   `action`             which Server Action receives the FormData. This is
 *                        the ONLY place the two paths diverge in what they
 *                        write, and neither action takes an agency from the
 *                        form — see features/partners/server/actions.ts.
 *   `errorNamespace`     which message block the returned error keys live in.
 *   `variant`            what the success panel offers next.
 *
 * The field labels stay in `apply.*` for both. They are the same questions.
 */

export type ProgramOption = {
  id: string;
  name: string;
  degree: string | null;
  durationYears: number | null;
  language: string | null;
  university: string;
  city: string;
  country: string;
  /**
   * The academic category, and the speciality where the course has one.
   *
   * Shown, never chosen separately: the applicant picks ONE program, and that
   * program is what `applications.program_id` points at. A second selector for
   * the level would be a second thing to keep in step with the first.
   *
   * `levelLabel` is already translated by the server component that builds
   * these options — this file has no business knowing the enum's spellings.
   */
  levelLabel: string | null;
  speciality: string | null;
};

type Attachment = { kind: DocumentKind; file: File };

const STEPS = ['personal', 'program', 'documents', 'review'] as const;
type Step = (typeof STEPS)[number];

const MAX_MB = Math.round(INTAKE_MAX_BYTES / (1024 * 1024));
const MAX_TOTAL_MB = Math.round(INTAKE_MAX_TOTAL_BYTES / (1024 * 1024));
/**
 * Above this many programs, the picker becomes a searchable combobox.
 *
 * Below it the cards win: they show the institution, the city, the degree and
 * the language, all of which a student weighing three options wants to read.
 * A dropdown would hide that behind a click. Above it the cards become a wall
 * to scroll and the search is worth more than the detail.
 */
const PROGRAM_PICKER_THRESHOLD = 6;

const asMb = (bytes: number) => Math.max(1, Math.round(bytes / (1024 * 1024)));

export type IntakeAction = (
  formData: FormData,
) => Promise<ActionResult<{ reference: string; studentId: string }>>;

export function ApplyWizard({
  programs,
  locale,
  action = submitApplication,
  variant = 'public',
  errorNamespace = 'apply.errors',
  successNamespace = 'apply.success',
}: {
  programs: ProgramOption[];
  /** Drives the localised country names and their sort order. */
  locale: string;
  /**
   * Where the submission goes. Defaults to the public, anonymous action.
   *
   * A Server Action reference is passed across the RSC boundary as an id, not
   * as code, so the browser cannot substitute another one: it can only invoke
   * the action this server rendered, and that action re-checks the caller.
   */
  action?: IntakeAction;
  variant?: 'public' | 'partner';
  errorNamespace?: string;
  successNamespace?: string;
}) {
  const t = useTranslations('apply');
  const tCrm = useTranslations('crm');
  const tErr = useTranslations(errorNamespace);
  const tSuccess = useTranslations(successNamespace);

  const [step, setStep] = useState<Step>('personal');
  const [pending, startTransition] = useTransition();
  const [submitted, setSubmitted] = useState<{ reference: string; studentId: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [nationality, setNationality] = useState('');
  const [city, setCity] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [passportNumber, setPassportNumber] = useState('');
  /**
   * The phone is TWO controls and ONE stored value.
   *
   * `students.phone` is a single column and the letter, the visa file and
   * every callback need a number somebody can actually dial, so the dialling
   * code and the local digits are recombined into `+<dial><digits>` before
   * they leave this component. Splitting the column instead would mean two
   * fields to join every time anyone wants to phone the student.
   */
  const [dialCode, setDialCode] = useState('');
  const [localNumber, setLocalNumber] = useState('');
  const [background, setBackground] = useState<EducationBackground | ''>('');
  const [programId, setProgramId] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);

  /**
   * Built once per locale, not per render: ~190 entries sorted with an
   * `Intl.Collator` is real work, and the list does not change while the
   * student is filling the form.
   */
  const countries = useMemo(() => countriesForLocale(locale), [locale]);

  /** Country name + dialling code, searchable by either. */
  const dialOptions: ComboboxOption[] = useMemo(
    () => countries.map((c) => ({ value: c.dial, label: `+${c.dial} · ${c.name}`, hint: c.code })),
    [countries],
  );
  const nationalityOptions: ComboboxOption[] = useMemo(
    () => countries.map((c) => ({ value: c.code, label: c.name, hint: `+${c.dial}` })),
    [countries],
  );
  const programOptions: ComboboxOption[] = useMemo(
    () =>
      programs.map((p) => ({
        value: p.id,
        // The speciality is part of the label, not the hint: two courses can
        // share a name and differ only by it, and a picker that hides the
        // distinguishing word is a picker people choose wrongly from.
        label: p.speciality ? `${p.name} · ${p.speciality}` : p.name,
        hint: [p.levelLabel, p.degree, p.language].filter(Boolean).join(' · ') || undefined,
      })),
    [programs],
  );
  const phone = dialCode && localNumber ? `+${dialCode}${localNumber.replace(/[^0-9]/g, '')}` : '';

  const requirements = useMemo(
    () => (background ? requirementsFor(background) : []),
    [background],
  );
  const missing = useMemo(
    () => (background ? missingMandatory(background, attachments) : []),
    [background, attachments],
  );
  const selectedProgram = programs.find((program) => program.id === programId) ?? null;

  /**
   * Everything attached travels in one request, and the server buffers it
   * whole. Checked here so the applicant is stopped before the upload rather
   * than by an unhandled body-size crash after it.
   */
  const totalBytes = attachments.reduce((sum, a) => sum + a.file.size, 0);
  const overBudget = totalBytes > INTAKE_MAX_TOTAL_BYTES;

  /* ---- step gates ------------------------------------------------------- */

  function validatePersonal() {
    const result = intakePersonalSchema.safeParse({
      fullName,
      email,
      phone,
      nationality,
      city,
      dateOfBirth,
      passportNumber,
    });
    if (result.success) {
      setErrors({});
      return true;
    }
    const flat = result.error.flatten().fieldErrors;
    setErrors(
      Object.fromEntries(Object.entries(flat).map(([key, value]) => [key, value?.[0] ?? ''])),
    );
    return false;
  }

  function validateProgram() {
    const result = intakeProgramSchema.safeParse({
      educationBackground: background,
      programId,
    });
    if (result.success) {
      setErrors({});
      return true;
    }
    const flat = result.error.flatten().fieldErrors;
    setErrors(
      Object.fromEntries(Object.entries(flat).map(([key, value]) => [key, value?.[0] ?? ''])),
    );
    return false;
  }

  function next() {
    if (step === 'personal' && !validatePersonal()) return;
    if (step === 'program' && !validateProgram()) return;
    // A failed submission left its message pinned to every step, so a correct
    // form still looked broken. Moving between steps clears it.
    setFormError(null);
    setStep(STEPS[STEPS.indexOf(step) + 1] ?? step);
  }

  function back() {
    setErrors({});
    setFormError(null);
    setStep(STEPS[STEPS.indexOf(step) - 1] ?? step);
  }

  function attach(kind: DocumentKind, file: File | null) {
    setFormError(null);
    if (!file) {
      setAttachments((current) => current.filter((a) => a.kind !== kind));
      return;
    }
    // Refused here as well as on the server, so the student is told before
    // they wait for an upload that was never going to be accepted.
    if (file.size === 0) return setFormError(tErr('emptyFile'));
    if (file.size > INTAKE_MAX_BYTES) return setFormError(tErr('tooLarge', { max: MAX_MB }));
    if (!(INTAKE_MIME_TYPES as readonly string[]).includes(file.type)) {
      return setFormError(tErr('unsupportedFile'));
    }
    setAttachments((current) => [...current.filter((a) => a.kind !== kind), { kind, file }]);
  }

  function submit() {
    setFormError(null);
    if (overBudget) {
      setFormError(tErr('totalTooLarge', { max: MAX_TOTAL_MB }));
      return;
    }
    const formData = new FormData();
    formData.set('fullName', fullName);
    formData.set('email', email);
    // Recombined into one dialable number, as the column stores it.
    formData.set('phone', phone);
    formData.set('nationality', nationality);
    formData.set('city', city);
    formData.set('dateOfBirth', dateOfBirth);
    formData.set('passportNumber', passportNumber);
    formData.set('educationBackground', background);
    formData.set('programId', programId);
    // Keyed by kind, so a missing optional slot cannot shift the others.
    for (const attachment of attachments) {
      formData.set(`documents[${attachment.kind}]`, attachment.file);
    }

    startTransition(async () => {
      const result = await action(formData);
      if (!result.ok) {
        /**
         * The action returns a FULLY QUALIFIED key — `apply.errors.x` or
         * `partner.intake.errors.x` — and `tErr` is already scoped to whichever
         * of those blocks this instance was given. Taking the last segment is
         * what makes one component read either namespace without knowing which
         * it was handed.
         */
        setFormError(tErr(result.error.split('.').pop() ?? 'unknown'));
        // The action reports WHICH fields failed. Without surfacing them the
        // applicant is told to check a form that looks entirely correct.
        if (result.fieldErrors) {
          setErrors(
            Object.fromEntries(
              Object.entries(result.fieldErrors).map(([key, value]) => [key, value?.[0] ?? '']),
            ),
          );
          const firstField = Object.keys(result.fieldErrors)[0];
          // Send them back to the step that actually holds the bad field.
          if (firstField && ['educationBackground', 'programId'].includes(firstField)) {
            setStep('program');
          } else if (firstField) {
            setStep('personal');
          }
        }
        return;
      }
      setSubmitted({ reference: result.data.reference, studentId: result.data.studentId });
    });
  }

  /**
   * Back to an empty form, for a partner filing a second student.
   *
   * Everything typed is cleared, deliberately including the fields a colleague
   * might be tempted to carry over: two students sharing a phone number or a
   * passport because a form remembered the last one is a data problem an admin
   * discovers much later.
   */
  function reset() {
    setSubmitted(null);
    setStep('personal');
    setFormError(null);
    setErrors({});
    setFullName('');
    setEmail('');
    setNationality('');
    setCity('');
    setDateOfBirth('');
    setPassportNumber('');
    setDialCode('');
    setLocalNumber('');
    setBackground('');
    setProgramId('');
    setAttachments([]);
  }

  /* ---- success ---------------------------------------------------------- */

  if (submitted) {
    return (
      <section
        aria-labelledby="apply-success-heading"
        className="mx-auto flex max-w-xl flex-col items-center gap-5 rounded-2xl border border-success/35 bg-success/8 p-8 text-center"
      >
        <FileCheck2 aria-hidden className="size-8 text-success" />
        <div className="flex flex-col gap-2">
          <h2 id="apply-success-heading" className="text-xl font-medium">
            {tSuccess('title')}
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">{tSuccess('body')}</p>
        </div>

        <div className="w-full rounded-xl border border-border bg-card px-4 py-3">
          <p className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            {tSuccess('reference')}
          </p>
          <p className="tabular mt-1 font-mono text-sm">{submitted.reference}</p>
        </div>

        <ol className="w-full space-y-2 text-start text-sm text-muted-foreground">
          <li>1 · {tSuccess('step1')}</li>
          <li>2 · {tSuccess('step2')}</li>
          <li>3 · {tSuccess('step3')}</li>
        </ol>

        {/* The locale-aware Link, not a bare anchor: `/` would drop the
            locale prefix and bounce an Arabic applicant to the English site. */}
        {variant === 'partner' ? (
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button asChild size="sm">
              <Link href={`/partner/students/${submitted.studentId}`}>
                {tSuccess('openStudent')}
              </Link>
            </Button>
            <Button variant="outline" size="sm" onClick={reset}>
              {tSuccess('addAnother')}
            </Button>
          </div>
        ) : (
          <Button asChild variant="outline" size="sm">
            <Link href={routes.home}>{tSuccess('backHome')}</Link>
          </Button>
        )}
      </section>
    );
  }

  const index = STEPS.indexOf(step);

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      {/* ---- step progression ------------------------------------------- */}
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        {STEPS.map((name, position) => {
          const done = position < index;
          const current = position === index;
          return (
            <li key={name} className="flex items-center gap-2">
              <span
                aria-current={current ? 'step' : undefined}
                className={cn(
                  'flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-2xs font-medium',
                  current && 'border-accent/40 bg-accent-soft text-accent',
                  done && 'border-border bg-secondary text-muted-foreground',
                  !current && !done && 'border-border text-muted-foreground/70',
                )}
              >
                {done ? <Check aria-hidden className="size-3" /> : <span>{position + 1}</span>}
                {t(`steps.${name}`)}
              </span>
              {position < STEPS.length - 1 && (
                <span aria-hidden className="text-muted-foreground/40">
                  ·
                </span>
              )}
            </li>
          );
        })}
      </ol>

      {/* ---- 1. personal ------------------------------------------------- */}
      {step === 'personal' && (
        <fieldset className="flex flex-col gap-4">
          <legend className="mb-1 text-lg font-medium">{t('personal.title')}</legend>
          <p className="text-sm text-muted-foreground">{t('personal.help')}</p>

          <Field id="fullName" label={t('personal.fullName')} error={errors.fullName}>
            <Input
              id="fullName"
              value={fullName}
              autoComplete="name"
              onChange={(event) => setFullName(event.target.value)}
            />
          </Field>
          <Field id="email" label={t('personal.email')} error={errors.email}>
            <Input
              id="email"
              type="email"
              value={email}
              autoComplete="email"
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>
          {/*
            Dialling code and local number, side by side.

            A native <select> rather than a custom listbox: ~190 options need
            keyboard type-ahead and a real scroll, and on a phone the OS wheel
            picker beats anything reimplemented in a div. It is also the only
            version that is accessible for free.
          */}
          <Field id="localNumber" label={t('personal.phone')} error={errors.phone}>
            <div className="flex gap-2">
              <Combobox
                id="dialCode"
                aria-label={t('personal.dialCode')}
                className="w-44 shrink-0"
                options={dialOptions}
                value={dialCode}
                onChange={setDialCode}
                placeholder={t('personal.dialCodePlaceholder')}
                searchPlaceholder={t('personal.searchCountry')}
                emptyLabel={t('personal.noCountry')}
              />
              <Input
                id="localNumber"
                type="tel"
                inputMode="tel"
                value={localNumber}
                autoComplete="tel-national"
                placeholder={t('personal.phonePlaceholder')}
                onChange={(event) => setLocalNumber(event.target.value)}
              />
            </div>
          </Field>

          <Field id="nationality" label={t('personal.nationality')} error={errors.nationality}>
            <Combobox
              id="nationality"
              options={nationalityOptions}
              value={nationality}
              onChange={setNationality}
              placeholder={t('personal.nationalityPlaceholder')}
              searchPlaceholder={t('personal.searchCountry')}
              emptyLabel={t('personal.noCountry')}
            />
          </Field>

          <Field
            id="city"
            label={t('personal.city')}
            hint={t('personal.cityHint')}
            error={errors.city}
          >
            <Input
              id="city"
              value={city}
              autoComplete="address-level2"
              onChange={(event) => setCity(event.target.value)}
            />
          </Field>

          {/*
            A native date input: it gives every platform its own familiar
            picker — a wheel on iOS, a calendar on desktop — localised by the
            browser, and it is keyboard-accessible for free. `max` is today, so
            a future birth date cannot even be picked.
          */}
          {/*
            The passport is a NUMBER now, not an upload. See the note in
            features/cases/requirements.ts: the number is what the letter and
            the visa file need, and the safest copy of a passport is the one
            never uploaded.
          */}
          <Field
            id="passportNumber"
            label={t('personal.passportNumber')}
            hint={t('personal.passportNumberHint')}
            error={errors.passportNumber}
          >
            <Input
              id="passportNumber"
              value={passportNumber}
              maxLength={14}
              autoComplete="off"
              spellCheck={false}
              className="uppercase"
              // Normalised as they type, because people copy a number off a
              // booklet with spaces in it.
              onChange={(event) =>
                setPassportNumber(event.target.value.replace(/[\s-]/g, '').toUpperCase())
              }
            />
          </Field>

          <Field
            id="dateOfBirth"
            label={t('personal.dateOfBirth')}
            hint={t('personal.dateOfBirthHint')}
            error={errors.dateOfBirth}
          >
            <Input
              id="dateOfBirth"
              type="date"
              value={dateOfBirth}
              max={new Date().toISOString().slice(0, 10)}
              autoComplete="bday"
              onChange={(event) => setDateOfBirth(event.target.value)}
            />
          </Field>
        </fieldset>
      )}

      {/* ---- 2. education & program -------------------------------------- */}
      {step === 'program' && (
        <fieldset className="flex flex-col gap-5">
          <legend className="mb-1 text-lg font-medium">{t('program.title')}</legend>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">{t('program.backgroundLabel')}</span>
            <p className="text-xs text-muted-foreground">{t('program.backgroundHelp')}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {educationBackgrounds.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={background === option}
                  onClick={() => setBackground(option)}
                  className={cn(
                    'rounded-xl border px-4 py-3 text-start transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    background === option
                      ? 'border-accent/40 bg-accent-soft'
                      : 'border-border bg-card hover:bg-secondary/70',
                  )}
                >
                  <span className="block text-sm font-medium">
                    {tCrm(`educationBackground.${option}`)}
                  </span>
                  <span className="mt-0.5 block text-2xs leading-relaxed text-muted-foreground">
                    {tCrm(`educationBackground.${option}Help`)}
                  </span>
                </button>
              ))}
            </div>
            {errors.educationBackground && <FieldError>{tErr('selectBackground')}</FieldError>}
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">{t('program.programLabel')}</span>
            {programs.length === 0 ? (
              // A real state: the catalogue is published by an admin, and
              // nothing is offered until somebody publishes it.
              <p className="rounded-xl border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">
                {t('program.noPrograms')}
              </p>
            ) : programs.length > PROGRAM_PICKER_THRESHOLD ? (
              <div className="flex flex-col gap-3">
                <Combobox
                  id="programId"
                  options={programOptions}
                  value={programId}
                  onChange={setProgramId}
                  placeholder={t('program.programPlaceholder')}
                  searchPlaceholder={t('program.searchProgram')}
                  emptyLabel={t('program.noMatch')}
                />
                {/* The detail the cards would have shown, for the one chosen. */}
                {selectedProgram && (
                  <p className="text-xs text-muted-foreground">
                    {selectedProgram.university} · {selectedProgram.city},{' '}
                    {selectedProgram.country}
                  </p>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {programs.map((program) => (
                  <button
                    key={program.id}
                    type="button"
                    aria-pressed={programId === program.id}
                    onClick={() => setProgramId(program.id)}
                    className={cn(
                      'rounded-xl border px-4 py-3 text-start transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      programId === program.id
                        ? 'border-accent/40 bg-accent-soft'
                        : 'border-border bg-card hover:bg-secondary/70',
                    )}
                  >
                    <span className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-sm font-medium">
                        {program.name}
                        {program.speciality && (
                          <span className="text-muted-foreground"> · {program.speciality}</span>
                        )}
                      </span>
                      {programId === program.id && (
                        <Check aria-hidden className="size-4 text-accent" />
                      )}
                    </span>
                    {program.levelLabel && (
                      <span className="mt-1 inline-block rounded-full border border-border px-2 py-0.5 text-2xs text-muted-foreground">
                        {program.levelLabel}
                      </span>
                    )}
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {program.university} · {program.city}, {program.country}
                    </span>
                    {(program.degree || program.durationYears || program.language) && (
                      <span className="mt-1 block text-2xs text-muted-foreground">
                        {[
                          program.degree,
                          program.durationYears
                            ? t('program.years', { years: program.durationYears })
                            : null,
                          program.language,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
            {errors.programId && <FieldError>{tErr('selectProgram')}</FieldError>}
          </div>
        </fieldset>
      )}

      {/* ---- 3. documents ------------------------------------------------- */}
      {step === 'documents' && (
        <fieldset className="flex flex-col gap-4">
          <legend className="mb-1 text-lg font-medium">{t('documents.title')}</legend>
          <p className="text-sm text-muted-foreground">
            {t('documents.help', { max: MAX_MB })}
          </p>

          {/* The running total, visible while files are being attached rather
              than discovered as a failure at the end. */}
          {attachments.length > 0 && (
            <p
              className={cn(
                'text-xs',
                overBudget ? 'font-medium text-destructive' : 'text-muted-foreground',
              )}
            >
              {overBudget
                ? tErr('totalTooLarge', { max: MAX_TOTAL_MB })
                : t('documents.total', { size: asMb(totalBytes), max: MAX_TOTAL_MB })}
            </p>
          )}

          {requirements.map((requirement) => {
            const attached = attachments.find((a) => a.kind === requirement.kind);
            return (
              <DocumentSlot
                key={requirement.kind}
                label={tCrm(`documentKind.${requirement.kind}`)}
                mandatory={requirement.mandatory}
                requiredLabel={t('documents.required')}
                optionalLabel={t('documents.optional')}
                chooseLabel={t('documents.choose')}
                replaceLabel={t('documents.replace')}
                removeLabel={t('documents.remove')}
                fileName={attached?.file.name ?? null}
                onSelect={(file) => attach(requirement.kind, file)}
              />
            );
          })}
        </fieldset>
      )}

      {/* ---- 4. review ---------------------------------------------------- */}
      {step === 'review' && background && (
        <section className="flex flex-col gap-5">
          <h2 className="text-lg font-medium">{t('review.title')}</h2>

          <dl className="grid gap-x-8 gap-y-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2">
            <Summary label={t('personal.fullName')} value={fullName} />
            <Summary label={t('personal.email')} value={email} />
            <Summary label={t('personal.phone')} value={phone} />
            {/* The country's own name, not the ISO code the database stores —
                a student reviewing their application should recognise it. */}
            <Summary
              label={t('personal.nationality')}
              value={nationality ? countryName(nationality, locale) : ''}
            />
            <Summary label={t('personal.city')} value={city} />
            <Summary label={t('personal.passportNumber')} value={passportNumber} />
            <Summary
              label={t('program.backgroundLabel')}
              value={tCrm(`educationBackground.${background}`)}
            />
            <Summary label={t('program.programLabel')} value={selectedProgram?.name ?? '—'} />
            {selectedProgram?.levelLabel && (
              <Summary label={t('program.levelLabel')} value={selectedProgram.levelLabel} />
            )}
            {selectedProgram?.speciality && (
              <Summary label={t('program.specialityLabel')} value={selectedProgram.speciality} />
            )}
          </dl>

          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">{t('review.documents')}</h3>
            <ul className="flex flex-col gap-1.5">
              {requirements.map((requirement) => {
                const attached = attachments.find((a) => a.kind === requirement.kind);
                const blocking = requirement.mandatory && !attached;
                return (
                  <li key={requirement.kind} className="flex items-start gap-2 text-sm">
                    {attached ? (
                      <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
                    ) : (
                      <CircleAlert
                        aria-hidden
                        className={cn(
                          'mt-0.5 size-4 shrink-0',
                          blocking ? 'text-destructive' : 'text-muted-foreground/60',
                        )}
                      />
                    )}
                    <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                      <span>{tCrm(`documentKind.${requirement.kind}`)}</span>
                      {/* Status in words, never colour alone. */}
                      <span className="text-2xs text-muted-foreground">
                        {attached
                          ? attached.file.name
                          : blocking
                            ? t('review.missing')
                            : t('documents.optional')}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          {missing.length > 0 && (
            <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
              <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              {t('review.blocked', {
                documents: missing.map((kind) => tCrm(`documentKind.${kind}`)).join(', '),
              })}
            </p>
          )}
        </section>
      )}

      {formError && (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      )}

      {/* ---- navigation ---------------------------------------------------- */}
      <div className="flex items-center justify-between gap-3 border-t border-border pt-5">
        <Button variant="ghost" size="sm" onClick={back} disabled={index === 0 || pending}>
          <ArrowLeft aria-hidden className="rtl:rotate-180" />
          {t('nav.back')}
        </Button>

        {step === 'review' ? (
          <Button
            size="sm"
            loading={pending}
            disabled={missing.length > 0 || overBudget}
            onClick={submit}
          >
            {t('nav.submit')}
          </Button>
        ) : (
          <Button size="sm" onClick={next} disabled={step === 'documents' && missing.length > 0}>
            {t('nav.next')}
            <ArrowRight aria-hidden className="rtl:rotate-180" />
          </Button>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && !error && <p className="text-2xs text-muted-foreground">{hint}</p>}
      {error && <FieldError>{error}</FieldError>}
    </div>
  );
}

function FieldError({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="text-2xs text-destructive">
      {children}
    </p>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
        {label}
      </dt>
      <dd className="truncate text-sm">{value || '—'}</dd>
    </div>
  );
}

function DocumentSlot({
  label,
  mandatory,
  requiredLabel,
  optionalLabel,
  chooseLabel,
  replaceLabel,
  removeLabel,
  fileName,
  onSelect,
}: {
  label: string;
  mandatory: boolean;
  requiredLabel: string;
  optionalLabel: string;
  chooseLabel: string;
  replaceLabel: string;
  removeLabel: string;
  fileName: string | null;
  onSelect: (file: File | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">{label}</span>
        <Badge variant={mandatory ? 'outline' : 'neutral'} size="sm">
          {mandatory ? requiredLabel : optionalLabel}
        </Badge>
      </div>

      {fileName ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <FileCheck2 aria-hidden className="size-3.5 shrink-0 text-success" />
            <span className="truncate">{fileName}</span>
          </span>
          <span className="flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={() => input.current?.click()}>
              {replaceLabel}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive hover:bg-destructive/10"
              onClick={() => {
                if (input.current) input.current.value = '';
                onSelect(null);
              }}
            >
              <Trash2 aria-hidden />
              {removeLabel}
            </Button>
          </span>
        </div>
      ) : (
        <Button variant="outline" size="sm" className="self-start" onClick={() => input.current?.click()}>
          <Paperclip aria-hidden />
          {chooseLabel}
        </Button>
      )}

      <input
        ref={input}
        type="file"
        className="sr-only"
        accept={INTAKE_MIME_TYPES.join(',')}
        onChange={(event) => onSelect(event.target.files?.[0] ?? null)}
      />
    </div>
  );
}
