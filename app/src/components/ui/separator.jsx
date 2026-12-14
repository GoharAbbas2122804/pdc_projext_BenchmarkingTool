import { cn } from '../../lib/utils';

export function Separator({ orientation = 'horizontal', className, ...props }) {
  return (
    <div
      role="separator"
      aria-orientation={orientation}
      className={cn(
        orientation === 'horizontal'
          ? 'h-[1px] w-full bg-[var(--border-hairline)]'
          : 'w-[1px] h-full bg-[var(--border-hairline)]',
        className
      )}
      {...props}
    />
  );
}
