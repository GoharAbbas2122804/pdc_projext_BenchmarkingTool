import { cva } from 'class-variance-authority';
import { cn } from '../../lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium leading-none',
  {
    variants: {
      tone: {
        emerald: 'bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]',
        orange: 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]',
        cobalt: 'bg-[var(--accent-cobalt-soft)] text-[var(--accent-cobalt)]',
        amber: 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]',
        bad: 'bg-[var(--accent-bad-soft)] text-[var(--accent-bad)]',
        neutral: 'bg-[var(--bg-pill)] text-[var(--text-secondary)]',
      },
    },
    defaultVariants: {
      tone: 'neutral',
    },
  }
);

export function Badge({ className, tone, ...props }) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
