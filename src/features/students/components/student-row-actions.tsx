'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { MoreHorizontal, User, FileText, FolderOpen, Stamp, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Link } from '@/i18n/navigation';
import { useWorkflowAction } from '@/lib/hooks/use-workflow-action';
import { deleteStudent } from '../server/actions';

/**
 * PER-ROW ACTIONS
 *
 * One visible control instead of four. A table with a button per action in
 * every row reads as a wall of blue and makes the primary action — open the
 * student — no more prominent than the others.
 *
 * So the row itself carries the primary path (the student's name is the link)
 * and this menu holds the rest. That keeps the table scannable and leaves the
 * action column a fixed, narrow width at every breakpoint.
 *
 * The trigger is a real `<button>` with an accessible name, not an icon in a
 * div — the menu is keyboard-reachable and announces itself. Items that have
 * no target are not rendered at all rather than rendered disabled, so the menu
 * never offers a dead end.
 *
 * This is the only client component in the students list. The table itself
 * stays a Server Component.
 */
export function StudentRowActions({
  studentId,
  studentName,
  studentHref,
  applicationHref,
  documentsHref,
  letterHref,
}: {
  studentId: string;
  studentName: string;
  studentHref: string;
  applicationHref: string | null;
  documentsHref: string;
  letterHref: string | null;
}) {
  const t = useTranslations('crm');
  const { pending, error, setError, run } = useWorkflowAction();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');

  /**
   * The typed name is compared here only to enable the button. The Server
   * Action compares it against the STORED name, which is the check that counts
   * — this one just stops the dialog being dismissed by reflex.
   */
  const matches = confirmation.trim().toLowerCase() === studentName.trim().toLowerCase();

  function close() {
    setConfirmOpen(false);
    setConfirmation('');
    setError(null);
  }

  function submit() {
    const formData = new FormData();
    formData.set('studentId', studentId);
    formData.set('confirmation', confirmation);

    // See `useWorkflowAction`: the spinner belongs to the mutation, not to the
    // page repaint that follows it.
    void run(() => deleteStudent(formData), close);
  }

  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('actions.menuFor', { name: studentName })}
        >
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem asChild>
          <Link href={studentHref}>
            <User aria-hidden className="size-4" />
            {t('actions.viewStudent')}
          </Link>
        </DropdownMenuItem>

        {applicationHref && (
          <DropdownMenuItem asChild>
            <Link href={applicationHref}>
              <FileText aria-hidden className="size-4" />
              {t('actions.openApplication')}
            </Link>
          </DropdownMenuItem>
        )}

        <DropdownMenuItem asChild>
          <Link href={documentsHref}>
            <FolderOpen aria-hidden className="size-4" />
            {t('actions.reviewDocuments')}
          </Link>
        </DropdownMenuItem>

        {letterHref && (
          <DropdownMenuItem asChild>
            <Link href={letterHref}>
              <Stamp aria-hidden className="size-4" />
              {t('actions.openLetter')}
            </Link>
          </DropdownMenuItem>
        )}

        {/* Separated and coloured, at the end. It is the only item here that
            destroys anything, and it must not sit flush against "open". */}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => setConfirmOpen(true)}
          className="text-destructive focus:bg-destructive/10 focus:text-destructive"
        >
          <Trash2 aria-hidden className="size-4" />
          {t('actions.deleteStudent')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>

    <Dialog open={confirmOpen} onOpenChange={(next) => (next ? setConfirmOpen(true) : close())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('deleteStudent.title')}</DialogTitle>
          <DialogDescription>{t('deleteStudent.description')}</DialogDescription>
        </DialogHeader>

        {/* What actually goes. An operator should not have to guess whether
            "delete the student" also means the passport scans. */}
        <div className="rounded-xl border border-destructive/30 bg-destructive/8 px-4 py-3">
          <p className="text-2xs font-semibold uppercase tracking-[0.08em] text-destructive">
            {t('deleteStudent.removes')}
          </p>
          <ul className="mt-2 flex flex-col gap-1 text-xs text-muted-foreground">
            <li>· {t('deleteStudent.itemApplication')}</li>
            <li>· {t('deleteStudent.itemDocuments')}</li>
            <li>· {t('deleteStudent.itemLetters')}</li>
            <li>· {t('deleteStudent.itemTimeline')}</li>
          </ul>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor={`confirm-${studentId}`}>
            {t('deleteStudent.confirmLabel', { name: studentName })}
          </Label>
          <Input
            id={`confirm-${studentId}`}
            value={confirmation}
            autoComplete="off"
            placeholder={studentName}
            onChange={(event) => setConfirmation(event.target.value)}
          />
        </div>

        {error && (
          <p role="alert" className="text-xs text-destructive">
            {t(error.replace(/^crm\./, ''))}
          </p>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={pending}>
            {t('actions.cancel')}
          </Button>
          <Button variant="destructive" loading={pending} disabled={!matches} onClick={submit}>
            <Trash2 aria-hidden />
            {t('deleteStudent.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}
