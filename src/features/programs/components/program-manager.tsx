'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Eye, EyeOff, ImageIcon, Pencil, Plus, Search } from 'lucide-react';
import { useWorkflowAction } from '@/lib/hooks/use-workflow-action';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  PROGRAM_IMAGE_MAX_BYTES,
  PROGRAM_IMAGE_MIME_TYPES,
  slugify,
} from '../schemas';
import { ACADEMIC_LEVELS, type LevelTariff, type ResolvedTariff } from '../levels';
import {
  createProgram,
  setProgramActive,
  updateLevelTariff,
  updateProgram,
} from '../server/actions';
import type { AcademicLevel, ActionResult } from '@/types';

/**
 * THE PROGRAM CATALOGUE
 * =====================
 *
 * An operational table and one dialog. Programs are the thing a student picks
 * on the public form, so this screen is small and consequential rather than
 * large and impressive.
 *
 * WHY THERE IS NO DELETE
 *
 * A program an application already selected has to keep showing on that case
 * forever — the admin looking at a two-year-old file needs to know what the
 * student actually applied to. Deleting would break the foreign key or null
 * the column and quietly rewrite history. Withdrawing takes it off the
 * application form and changes nothing that already happened, which is what
 * "removing a program" actually means in this business.
 *
 * The table therefore shows the application count: it is the number that tells
 * an admin whether anyone is affected by withdrawing.
 */

export type ProgramRow = {
  id: string;
  name: string;
  slug: string;
  degree: string | null;
  description: string | null;
  imageUrl: string | null;
  position: number;
  durationYears: number | null;
  language: string | null;
  /**
   * What a student pays for this program, and in which currency.
   *
   * Null means "no price on file", which is a legitimate state: a program can
   * be published for enquiries before the institute confirms the fee. It is
   * also the one state that blocks a payment — the case page says so and
   * points back here.
   */
  tuitionAmount: number | null;
  tuitionCurrency: string;
  /**
   * THE HIERARCHY. `level` drives the default tariff and the filter; null is a
   * row nobody has classified yet, which is a legitimate state and not an
   * error. `speciality` is whatever the administrator entered — this product
   * ships none.
   */
  level: AcademicLevel | null;
  speciality: string | null;
  companyFee: number | null;
  /** What the program actually charges, resolved server-side. Read-only here. */
  tariff: ResolvedTariff;
  isActive: boolean;
  applicationCount: number;
  updatedAt: string;
};

export type LevelTariffRow = LevelTariff;

const EMPTY: ProgramRow = {
  id: '',
  name: '',
  slug: '',
  level: null,
  speciality: null,
  companyFee: null,
  tariff: {
    tuitionAmount: null,
    tuitionCurrency: 'USD',
    companyFee: null,
    source: 'none',
    firstYearTotal: null,
  },
  degree: null,
  description: null,
  imageUrl: null,
  position: 0,
  durationYears: null,
  language: null,
  tuitionAmount: null,
  tuitionCurrency: 'USD',
  isActive: false,
  applicationCount: 0,
  updatedAt: '',
};

export function ProgramManager({
  programs,
  levels,
}: {
  programs: ProgramRow[];
  levels: LevelTariff[];
}) {
  const t = useTranslations('admin.programs');
  /**
   * The three category labels live in the PUBLIC `programs` namespace, not
   * under `admin`: the application form shows them to anonymous visitors, and
   * one label in two places is one label that eventually disagrees with itself.
   */
  const tLevels = useTranslations('programs.levels');
  const { pending, error, setError, run } = useWorkflowAction();

  /**
   * SEARCH AND FILTERS ARE CLIENT-SIDE HERE, and that is a deliberate
   * exception to how every other list in this product works.
   *
   * Students, applications and documents filter through the URL and the
   * repository, because those tables grow without limit and a page of ten is
   * the only thing that can be rendered. The catalogue is different in kind: it
   * is a handful of rows an admin maintains by hand, it is already fetched
   * whole for the application counts, and a round trip per keystroke would be
   * slower than the filtering.
   *
   * IT FILTERS WHAT THE SERVER ALREADY DECIDED TO SEND. The rows arrive from
   * `listForAdmin`, which refuses a non-admin outright; nothing here widens
   * what was returned, and nothing here is a permission check.
   */
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<AcademicLevel | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const [editing, setEditing] = useState<ProgramRow | null>(null);
  const [form, setForm] = useState<ProgramRow>(EMPTY);
  /** Whether the admin touched the slug. Until then it follows the name. */
  const [slugEdited, setSlugEdited] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);

  function open(program: ProgramRow | null) {
    setEditing(program ?? EMPTY);
    setForm(program ?? EMPTY);
    setSlugEdited(Boolean(program));
    setImageFile(null);
    setError(null);
  }

  function submit() {
    setError(null);
    const data = new FormData();
    if (form.id) data.set('id', form.id);
    data.set('name', form.name);
    data.set('slug', form.slug);
    data.set('level', form.level ?? '');
    data.set('speciality', form.speciality ?? '');
    data.set('companyFee', form.companyFee === null ? '' : String(form.companyFee));
    data.set('degree', form.degree ?? '');
    data.set('description', form.description ?? '');
    data.set('durationYears', form.durationYears === null ? '' : String(form.durationYears));
    data.set('language', form.language ?? '');
    // Empty string, not '0'. The schema reads '' as "no price on file"; a zero
    // would be refused by the CHECK with an error nobody can act on.
    data.set('tuitionAmount', form.tuitionAmount === null ? '' : String(form.tuitionAmount));
    data.set('tuitionCurrency', form.tuitionCurrency || 'USD');
    data.set('imageUrl', form.imageUrl ?? '');
    data.set('position', String(form.position));
    data.set('isActive', String(form.isActive));
    if (imageFile) data.set('imageFile', imageFile);

    // See `useWorkflowAction`: the spinner belongs to the mutation, not to the
    // page repaint that follows it.
    const action: () => Promise<ActionResult<unknown>> = form.id
      ? () => updateProgram(data)
      : () => createProgram(data);
    void run(action, () => setEditing(null));
  }

  /**
   * What the FORM would inherit if the tuition and fee fields were left empty.
   *
   * Shown as the placeholder and named in the hint, so an admin choosing
   * "Bachelor" can see the 3,800 they are about to inherit rather than
   * wondering whether an empty field means free.
   */
  const formLevelTariff = form.level ? (levels.find((l) => l.level === form.level) ?? null) : null;
  const inheritedTuition = formLevelTariff
    ? `${formLevelTariff.tuitionCurrency} ${formLevelTariff.tuitionAmount.toLocaleString('en-US')}`
    : null;
  const inheritedFee = formLevelTariff
    ? `${formLevelTariff.tuitionCurrency} ${formLevelTariff.companyFee.toLocaleString('en-US')}`
    : null;

  const query = search.trim().toLowerCase();
  const visible = programs.filter((program) => {
    if (levelFilter !== 'all' && program.level !== levelFilter) return false;
    if (statusFilter === 'active' && !program.isActive) return false;
    if (statusFilter === 'inactive' && program.isActive) return false;
    if (!query) return true;
    // Name, speciality and identifier: the three things an admin knows a
    // program by. The degree is not searched — "MD" would match everything.
    return [program.name, program.speciality, program.slug]
      .filter(Boolean)
      .some((value) => value!.toLowerCase().includes(query));
  });

  function toggle(program: ProgramRow) {
    const data = new FormData();
    data.set('id', program.id);
    data.set('isActive', String(!program.isActive));
    void run(() => setProgramActive(data));
  }

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{t('subtitle')}</p>
        <Button size="sm" onClick={() => open(null)}>
          <Plus aria-hidden />
          {t('add')}
        </Button>
      </div>

      <LevelTariffPanel levels={levels} />

      {/* Hidden for a single program: a search box and two filters above one
          row is furniture, not help. From two rows up they earn their place —
          a real catalogue has three levels and a speciality per course. */}
      {programs.length > 1 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[14rem] flex-1">
            <Search
              aria-hidden
              className="pointer-events-none absolute inset-y-0 start-3 my-auto size-4 text-muted-foreground"
            />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('searchPlaceholder')}
              aria-label={t('searchPlaceholder')}
              className="ps-9"
            />
          </div>

          <select
            value={levelFilter}
            onChange={(event) => setLevelFilter(event.target.value as AcademicLevel | 'all')}
            aria-label={t('fields.level')}
            className="h-10 rounded-xl border border-border bg-card px-3 text-sm"
          >
            <option value="all">{t('filters.allLevels')}</option>
            {ACADEMIC_LEVELS.map((level) => (
              <option key={level} value={level}>
                {tLevels(level)}
              </option>
            ))}
            <option value="">{t('filters.noLevel')}</option>
          </select>

          <select
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as 'all' | 'active' | 'inactive')
            }
            aria-label={t('columns.status')}
            className="h-10 rounded-xl border border-border bg-card px-3 text-sm"
          >
            <option value="all">{t('filters.allStatuses')}</option>
            <option value="active">{t('status.active')}</option>
            <option value="inactive">{t('status.inactive')}</option>
          </select>

          {(search || levelFilter !== 'all' || statusFilter !== 'all') && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearch('');
                setLevelFilter('all');
                setStatusFilter('all');
              }}
            >
              {t('filters.clear')}
            </Button>
          )}
        </div>
      )}

      {programs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-10 text-center">
          <ImageIcon aria-hidden className="mx-auto size-6 text-muted-foreground" />
          <p className="mt-3 text-sm font-medium">{t('emptyTitle')}</p>
          <p className="mx-auto mt-1 max-w-prose text-xs text-muted-foreground">
            {t('emptyBody')}
          </p>
          <Button size="sm" className="mt-4" onClick={() => open(null)}>
            <Plus aria-hidden />
            {t('add')}
          </Button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="w-full min-w-[46rem] text-sm">
            <thead className="bg-secondary/60 text-2xs uppercase tracking-[0.08em] text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 text-start font-semibold">{t('columns.program')}</th>
                <th className="px-4 py-2.5 text-start font-semibold">{t('columns.level')}</th>
                <th className="px-4 py-2.5 text-start font-semibold">{t('columns.details')}</th>
                <th className="px-4 py-2.5 text-start font-semibold">
                  {t('columns.applications')}
                </th>
                <th className="px-4 py-2.5 text-start font-semibold">{t('columns.status')}</th>
                <th className="px-4 py-2.5 text-end font-semibold">{t('columns.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 && (
                <tr className="border-t border-border">
                  <td colSpan={6} className="px-4 py-8 text-center text-sm text-muted-foreground">
                    {t('noMatch')}
                  </td>
                </tr>
              )}
              {visible.map((program) => (
                <tr key={program.id} className="border-t border-border">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      {/* Plain <img>: the URL is admin-supplied and may point
                          at any host, which next/image would refuse without a
                          remotePatterns entry per domain. */}
                      {program.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={program.imageUrl}
                          alt=""
                          className="size-10 shrink-0 rounded-lg object-cover"
                        />
                      ) : (
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary">
                          <ImageIcon aria-hidden className="size-4 text-muted-foreground" />
                        </span>
                      )}
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate font-medium">{program.name}</span>
                        {/* The speciality sits under the course name, which is
                            the hierarchy the contract prints: course of study,
                            then speciality. */}
                        {program.speciality ? (
                          <span className="truncate text-2xs text-muted-foreground">
                            {program.speciality}
                          </span>
                        ) : (
                          <span className="tabular truncate font-mono text-2xs text-muted-foreground">
                            {program.slug}
                          </span>
                        )}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {program.level ? (
                      <Badge variant="neutral" size="sm">
                        {tLevels(program.level)}
                      </Badge>
                    ) : (
                      <span className="text-2xs text-muted-foreground">{t('filters.noLevel')}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {[
                      program.degree,
                      program.durationYears ? t('years', { years: program.durationYears }) : null,
                      program.language,
                      /*
                        THE RESOLVED price, not the override column. A bachelor
                        program that inherits its level's tariff has
                        `tuitionAmount` null and still costs $3,800 — printing
                        the column here would tell an admin it has no price.
                        Where the figure came from is said out loud below.
                      */
                      program.tariff.tuitionAmount === null
                        ? null
                        : `${program.tariff.tuitionCurrency} ${program.tariff.tuitionAmount.toLocaleString('en-US')}${
                            program.tariff.source === 'level' ? ` ${t('inherited')}` : ''
                          }`,
                    ]
                      .filter(Boolean)
                      .join(' · ') || '—'}
                  </td>
                  <td className="tabular px-4 py-3">{program.applicationCount}</td>
                  <td className="px-4 py-3">
                    {/* Icon plus word — never colour alone. */}
                    <Badge variant={program.isActive ? 'success' : 'outline'} size="sm">
                      {program.isActive ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
                      {program.isActive ? t('status.active') : t('status.inactive')}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <Button variant="ghost" size="sm" onClick={() => open(program)}>
                        <Pencil aria-hidden />
                        {t('edit')}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={pending}
                        onClick={() => toggle(program)}
                      >
                        {program.isActive ? t('deactivate') : t('activate')}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={editing !== null} onOpenChange={(next) => (next ? undefined : setEditing(null))}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{form.id ? t('editTitle') : t('createTitle')}</DialogTitle>
            <DialogDescription>{t('formHelp')}</DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="program-name">{t('fields.name')}</Label>
              <Input
                id="program-name"
                value={form.name}
                onChange={(event) => {
                  const name = event.target.value;
                  // The slug follows the name until the admin edits it, then
                  // it stops moving — a published slug is a public URL.
                  setForm((f) => ({
                    ...f,
                    name,
                    slug: slugEdited ? f.slug : slugify(name),
                  }));
                }}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="program-slug">{t('fields.slug')}</Label>
              <Input
                id="program-slug"
                value={form.slug}
                onChange={(event) => {
                  setSlugEdited(true);
                  setForm((f) => ({ ...f, slug: event.target.value }));
                }}
              />
              <p className="text-2xs text-muted-foreground">{t('fields.slugHint')}</p>
            </div>

            {/*
              THE HIERARCHY, in the order the contract states it: category,
              then course, then speciality. The level is first because it
              decides the tariff every field below inherits.
            */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="program-level">{t('fields.level')}</Label>
                <select
                  id="program-level"
                  value={form.level ?? ''}
                  onChange={(event) =>
                    setForm((f) => ({
                      ...f,
                      level: (event.target.value || null) as AcademicLevel | null,
                    }))
                  }
                  className="h-10 rounded-xl border border-border bg-card px-3 text-sm"
                >
                  <option value="">{t('fields.levelNone')}</option>
                  {ACADEMIC_LEVELS.map((level) => (
                    <option key={level} value={level}>
                      {tLevels(level)}
                    </option>
                  ))}
                </select>
                <p className="text-2xs text-muted-foreground">{t('fields.levelHint')}</p>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="program-speciality">{t('fields.speciality')}</Label>
                <Input
                  id="program-speciality"
                  value={form.speciality ?? ''}
                  onChange={(event) =>
                    setForm((f) => ({ ...f, speciality: event.target.value || null }))
                  }
                />
                <p className="text-2xs text-muted-foreground">{t('fields.specialityHint')}</p>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="program-description">{t('fields.description')}</Label>
              <Textarea
                id="program-description"
                rows={3}
                value={form.description ?? ''}
                onChange={(event) => setForm((f) => ({ ...f, description: event.target.value }))}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="program-degree">{t('fields.degree')}</Label>
                <Input
                  id="program-degree"
                  value={form.degree ?? ''}
                  onChange={(event) => setForm((f) => ({ ...f, degree: event.target.value }))}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="program-duration">{t('fields.duration')}</Label>
                <Input
                  id="program-duration"
                  type="number"
                  min={1}
                  max={12}
                  step="0.5"
                  value={form.durationYears ?? ''}
                  onChange={(event) =>
                    setForm((f) => ({
                      ...f,
                      durationYears: event.target.value ? Number(event.target.value) : null,
                    }))
                  }
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="program-language">{t('fields.language')}</Label>
                <Input
                  id="program-language"
                  value={form.language ?? ''}
                  onChange={(event) => setForm((f) => ({ ...f, language: event.target.value }))}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="program-position">{t('fields.position')}</Label>
                <Input
                  id="program-position"
                  type="number"
                  min={0}
                  value={form.position}
                  onChange={(event) =>
                    setForm((f) => ({ ...f, position: Number(event.target.value) || 0 }))
                  }
                />
                <p className="text-2xs text-muted-foreground">{t('fields.positionHint')}</p>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="program-tuition">{t('fields.tuition')}</Label>
                <Input
                  id="program-tuition"
                  type="number"
                  /*
                    NOT `required` any more. A program with a level inherits the
                    contract tariff, and demanding the figure again would force
                    an admin to retype 3,800 on every bachelor course — which is
                    exactly how two numbers start disagreeing. The server
                    refuses only the case that genuinely has no price anywhere:
                    no level AND no amount.
                  */
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  placeholder={inheritedTuition ?? ''}
                  value={form.tuitionAmount ?? ''}
                  onChange={(event) =>
                    setForm((f) => ({
                      ...f,
                      tuitionAmount: event.target.value ? Number(event.target.value) : null,
                    }))
                  }
                />
                <p className="text-2xs text-muted-foreground">
                  {inheritedTuition
                    ? t('fields.tuitionInherits', { amount: inheritedTuition })
                    : t('fields.tuitionHint')}
                </p>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="program-fee">{t('fields.companyFee')}</Label>
                <Input
                  id="program-fee"
                  type="number"
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  placeholder={inheritedFee ?? ''}
                  value={form.companyFee ?? ''}
                  onChange={(event) =>
                    setForm((f) => ({
                      ...f,
                      companyFee: event.target.value === '' ? null : Number(event.target.value),
                    }))
                  }
                />
                <p className="text-2xs text-muted-foreground">
                  {inheritedFee
                    ? t('fields.companyFeeInherits', { amount: inheritedFee })
                    : t('fields.companyFeeHint')}
                </p>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="program-currency">{t('fields.currency')}</Label>
                <Input
                  id="program-currency"
                  value={form.tuitionCurrency}
                  maxLength={3}
                  // Uppercased as typed: the schema wants ISO 4217 and an admin
                  // typing "usd" should not see a validation error for it.
                  onChange={(event) =>
                    setForm((f) => ({ ...f, tuitionCurrency: event.target.value.toUpperCase() }))
                  }
                  className="font-mono uppercase"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="program-image">{t('fields.image')}</Label>
              <input
                id="program-image"
                type="file"
                accept={PROGRAM_IMAGE_MIME_TYPES.join(',')}
                onChange={(event) => setImageFile(event.target.files?.[0] ?? null)}
                className={[
                  'block w-full rounded-xl border border-border bg-card text-sm',
                  'file:me-3 file:rounded-s-xl file:border-0 file:bg-secondary',
                  'file:px-4 file:py-2.5 file:text-sm file:font-medium',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                ].join(' ')}
              />
              <p className="text-2xs text-muted-foreground">
                {t('fields.imageHint', {
                  max: Math.round(PROGRAM_IMAGE_MAX_BYTES / (1024 * 1024)),
                })}
              </p>
              <Input
                aria-label={t('fields.imageUrl')}
                placeholder={t('fields.imageUrl')}
                value={form.imageUrl ?? ''}
                onChange={(event) => setForm((f) => ({ ...f, imageUrl: event.target.value }))}
              />
            </div>

            <label className="flex items-start gap-2.5 rounded-xl border border-border bg-secondary/50 px-4 py-3">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(event) => setForm((f) => ({ ...f, isActive: event.target.checked }))}
                className="mt-0.5 size-4"
              />
              <span className="flex flex-col">
                <span className="text-sm font-medium">{t('fields.active')}</span>
                <span className="text-2xs leading-relaxed text-muted-foreground">
                  {t('fields.activeHint')}
                </span>
              </span>
            </label>
          </div>

          {error && (
            <p role="alert" className={cn('text-xs text-destructive')}>
              {t(error.replace(/^admin\.programs\./, ''))}
            </p>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)} disabled={pending}>
              {t('cancel')}
            </Button>
            <Button loading={pending} disabled={!form.name || !form.slug} onClick={submit}>
              {form.id ? t('save') : t('create')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * THE THREE CONTRACT TARIFFS
 * ==========================
 *
 * Editable, because the client changes prices and must not need a deploy to do
 * it — and visible on this screen rather than buried in settings, because the
 * figure a program inherits is only comprehensible next to the programs that
 * inherit it.
 *
 * THREE ROWS, AND ONLY EVER THREE. There is no "add level" control here, in
 * the Server Action, or in the database: `program_levels` carries no insert
 * and no delete policy. The categories are the enrolment contract's, and
 * adding a fourth is a migration — which is the right amount of friction for a
 * term somebody signed.
 *
 * WHAT EDITING ONE CANNOT DO: move a balance. Every payment account holds the
 * `total_due` snapshotted when an admin opened it, and every receipt prints
 * figures copied onto the payment row. Changing a tariff changes what the NEXT
 * account is offered. Nothing that already happened is re-derived, and the
 * notice below says so to the person about to press Save.
 *
 * RTL: logical utilities only — `gap-`, `ms-`, `text-start`.
 */
function LevelTariffPanel({ levels }: { levels: LevelTariff[] }) {
  const t = useTranslations('admin.programs');
  const tLevels = useTranslations('programs.levels');
  const { pending, error, run } = useWorkflowAction();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<LevelTariff | null>(null);

  function save(tariff: LevelTariff) {
    const data = new FormData();
    data.set('level', tariff.level);
    data.set('tuitionAmount', String(tariff.tuitionAmount));
    data.set('tuitionCurrency', tariff.tuitionCurrency);
    data.set('companyFee', String(tariff.companyFee));

    // See `useWorkflowAction`: the spinner belongs to the mutation, not to the
    // page repaint that follows it.
    void run(() => updateLevelTariff(data), () => setEditing(null));
  }

  if (levels.length === 0) return null;

  return (
    <section className="mb-6 rounded-2xl border border-border bg-secondary/30 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-sm font-semibold">{t('tariffs.title')}</h2>
          <p className="text-2xs text-muted-foreground">{t('tariffs.subtitle')}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setOpen((value) => !value)}>
          {open ? t('tariffs.hide') : t('tariffs.show')}
        </Button>
      </div>

      {open && (
        <ul className="mt-3 flex flex-col gap-2">
          {levels.map((tariff) => {
            const isEditing = editing?.level === tariff.level;
            const row = isEditing ? editing : tariff;
            return (
              <li
                key={tariff.level}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3"
              >
                <span className="text-sm font-medium">{tLevels(tariff.level)}</span>

                {isEditing ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      aria-label={t('fields.tuition')}
                      value={row.tuitionAmount}
                      onChange={(event) =>
                        setEditing({ ...row, tuitionAmount: Number(event.target.value) })
                      }
                      className="w-28"
                    />
                    <Input
                      aria-label={t('fields.currency')}
                      value={row.tuitionCurrency}
                      maxLength={3}
                      onChange={(event) =>
                        setEditing({ ...row, tuitionCurrency: event.target.value.toUpperCase() })
                      }
                      className="w-20 font-mono uppercase"
                    />
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      aria-label={t('fields.companyFee')}
                      value={row.companyFee}
                      onChange={(event) =>
                        setEditing({ ...row, companyFee: Number(event.target.value) })
                      }
                      className="w-28"
                    />
                    <Button size="sm" loading={pending} onClick={() => save(row)}>
                      {t('save')}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setEditing(null)}>
                      {t('cancel')}
                    </Button>
                  </span>
                ) : (
                  <span className="flex flex-wrap items-center gap-3">
                    <span className="tabular text-sm">
                      {tariff.tuitionCurrency} {tariff.tuitionAmount.toLocaleString('en-US')}
                      <span className="text-muted-foreground"> {t('tariffs.perYear')}</span>
                    </span>
                    <span className="tabular text-xs text-muted-foreground">
                      + {tariff.tuitionCurrency} {tariff.companyFee.toLocaleString('en-US')}{' '}
                      {t('tariffs.fee')}
                    </span>
                    <Button variant="ghost" size="sm" onClick={() => setEditing(tariff)}>
                      <Pencil aria-hidden />
                      {t('edit')}
                    </Button>
                  </span>
                )}
              </li>
            );
          })}

          {/* Not decoration. An admin who does not know this will assume a
              price change fixes an old account, and will be wrong. */}
          <li className="text-2xs leading-relaxed text-muted-foreground">
            {t('tariffs.notice')}
          </li>

          {error && (
            <li role="alert" className="text-xs text-destructive">
              {t(error.replace(/^admin\.programs\./, ''))}
            </li>
          )}
        </ul>
      )}
    </section>
  );
}
