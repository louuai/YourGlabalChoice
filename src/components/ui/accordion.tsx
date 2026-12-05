'use client';

import * as React from 'react';
import * as AccordionPrimitive from '@radix-ui/react-accordion';
import { Plus } from 'lucide-react';
import { cn } from '@/lib/utils';

const Accordion = AccordionPrimitive.Root;

function AccordionItem({
  className,
  ...props
}: React.ComponentProps<typeof AccordionPrimitive.Item>) {
  return (
    <AccordionPrimitive.Item
      className={cn('border-b border-border last:border-b-0', className)}
      {...props}
    />
  );
}

function AccordionTrigger({
  className,
  children,
  ...props
}: React.ComponentProps<typeof AccordionPrimitive.Trigger>) {
  return (
    <AccordionPrimitive.Header className="flex">
      <AccordionPrimitive.Trigger
        className={cn(
          'group flex flex-1 items-start justify-between gap-8 py-7 text-start',
          'text-lg font-medium tracking-[-0.02em] transition-colors duration-300 md:text-xl',
          'hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          'data-[state=open]:text-primary',
          className,
        )}
        {...props}
      >
        {children}
        <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-border transition-colors duration-300 group-hover:border-accent/40 group-data-[state=open]:border-accent/40 group-data-[state=open]:bg-accent-soft">
          <Plus className="size-4 text-muted-foreground transition-transform duration-400 ease-[cubic-bezier(0.16,1,0.3,1)] group-data-[state=open]:rotate-45 group-data-[state=open]:text-accent" />
        </span>
      </AccordionPrimitive.Trigger>
    </AccordionPrimitive.Header>
  );
}

function AccordionContent({
  className,
  children,
  ...props
}: React.ComponentProps<typeof AccordionPrimitive.Content>) {
  return (
    <AccordionPrimitive.Content
      className="overflow-hidden data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down"
      {...props}
    >
      <div
        className={cn(
          'max-w-(--container-prose) pb-8 pe-12 text-base leading-[1.7] text-muted-foreground',
          className,
        )}
      >
        {children}
      </div>
    </AccordionPrimitive.Content>
  );
}

export { Accordion, AccordionItem, AccordionTrigger, AccordionContent };
