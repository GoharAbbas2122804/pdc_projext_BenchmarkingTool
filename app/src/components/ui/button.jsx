import { forwardRef } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva } from 'class-variance-authority';
import { cn } from '../../lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-xl text-sm font-medium cursor-pointer select-none disabled:opacity-45 disabled:pointer-events-none transition-[opacity,background-color,border-color,transform,box-shadow] duration-150 active:scale-[0.98] whitespace-nowrap',
  {
    variants: {
      variant: {
        primary:
          'bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] font-semibold hover:opacity-90 shadow-[var(--cta-glow)]',
        emeraldOutline:
          'bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] border border-[var(--border-accent)] hover:bg-[var(--accent-emerald)] hover:text-white',
        secondary:
          'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-[var(--accent-primary)]',
        outline:
          'bg-transparent text-[var(--text-primary)] border border-[var(--border-hairline)] hover:bg-[var(--bg-elevated)] hover:border-[var(--accent-primary)]',
        ghost:
          'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-pill)]',
        danger:
          'bg-[var(--accent-bad-soft)] text-[var(--accent-bad)] border border-transparent hover:bg-[var(--accent-bad)] hover:text-white',
      },
      size: {
        sm: 'h-9 px-3.5 text-sm rounded-lg',
        md: 'h-10 px-4 text-sm rounded-xl',
        lg: 'h-11 px-5 sm:px-6 text-sm sm:text-base font-semibold rounded-xl',
        icon: 'h-9 w-9 rounded-xl p-0',
      },
    },
    defaultVariants: {
      variant: 'secondary',
      size: 'md',
    },
  }
);

export const Button = forwardRef(({ className, variant, size, asChild = false, ...props }, ref) => {
  const Comp = asChild ? Slot : 'button';
  return <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
});
Button.displayName = 'Button';

export { buttonVariants };
