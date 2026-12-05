import { getTranslations, setRequestLocale } from 'next-intl/server';
import { DashboardPageHeader } from '@/components/layout/page-shell';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import {
  ProgramManager,
  type ProgramRow,
} from '@/features/programs/components/program-manager';

export const dynamic = 'force-dynamic';

/**
 * ADMIN — PROGRAM CATALOGUE
 *
 * The catalogue decides what a student can apply to, so this is the one admin
 * screen whose output is visible to the public. `listForAdmin` returns active
 * AND withdrawn programs — the admin needs to see what they took down.
 */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);

  const user = await requireRole('admin');
  const t = await getTranslations('admin.programs');

  const ctx = repositoryContext(user);
  const repos = getRepositories();

  /**
   * The catalogue AND the three tariffs. Both are needed to render one row:
   * a program that inherits its price has none of its own, and the table would
   * otherwise show an empty cell for a program that plainly costs something.
   */
  const [programs, levels] = await Promise.all([
    repos.programs.listForAdmin(ctx),
    repos.programs.levels(ctx),
  ]);

  const rows: ProgramRow[] = programs.map((program) => ({
    id: program.id,
    name: program.name,
    slug: program.slug,
    degree: program.degree,
    description: program.description,
    imageUrl: program.imageUrl,
    position: program.position,
    durationYears: program.durationYears,
    language: program.language,
    tuitionAmount: program.tuitionAmount,
    tuitionCurrency: program.tuitionCurrency,
    level: program.level,
    speciality: program.speciality,
    companyFee: program.companyFee,
    tariff: program.tariff,
    isActive: program.isActive,
    applicationCount: program.applicationCount,
    updatedAt: program.updatedAt,
  }));

  return (
    <>
      <DashboardPageHeader title={t('title')} />
      <ProgramManager programs={rows} levels={levels} />
    </>
  );
}
