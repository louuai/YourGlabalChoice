import { cn } from '@/lib/utils';
import { Container } from './container';
import { Eyebrow } from './eyebrow';

/** Shared hero band for every inner public page. */
export function PageHeader({
  eyebrow,
  title,
  description,
  className,
  children,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <header className={cn('relative overflow-hidden bg-surface-sunken pb-16 pt-32 md:pb-24 md:pt-44', className)}>
      <div aria-hidden className="bg-aurora absolute inset-0 opacity-70" />
      <Container className="relative">
        <div className="flex max-w-3xl flex-col gap-5">
          {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
          <h1 className="text-display-md font-display font-normal">{title}</h1>
          {description && (
            <p className="max-w-prose text-lg leading-relaxed text-muted-foreground">
              {description}
            </p>
          )}
          {children}
        </div>
      </Container>
    </header>
  );
}
