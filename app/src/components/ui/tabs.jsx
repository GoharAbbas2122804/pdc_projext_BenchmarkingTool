import * as TabsPrimitive from '@radix-ui/react-tabs';
import { cn } from '../../lib/utils';

export const Tabs = TabsPrimitive.Root;

export function TabsList({ className, ...props }) {
  return (
    <TabsPrimitive.List
      className={cn(
        'inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full p-1 bg-[var(--bg-pill)] border border-[var(--border-hairline)] scrollbar-none select-none',
        className
      )}
      {...props}
    />
  );
}

export function TabsTrigger({ className, ...props }) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 sm:px-4 py-1.5 text-xs sm:text-sm font-medium text-[var(--text-secondary)] cursor-pointer transition-colors data-[state=active]:bg-[var(--bg-pill-active)] data-[state=active]:text-[var(--text-primary)] data-[state=active]:shadow-sm data-[state=active]:border-[var(--border-accent)]',
        className
      )}
      {...props}
    />
  );
}

export function TabsContent({ className, forceMount, ...props }) {
  return (
    <TabsPrimitive.Content
      forceMount={forceMount}
      className={cn(
        'outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/40 rounded-xl mt-0 data-[state=inactive]:hidden',
        className
      )}
      {...props}
    />
  );
}
