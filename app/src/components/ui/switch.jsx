import * as SwitchPrimitive from '@radix-ui/react-switch';
import { cn } from '../../lib/utils';

export function Switch({ className, ...props }) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        'peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] transition-colors data-[state=checked]:bg-[var(--accent-primary)] data-[state=checked]:border-transparent',
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          'pointer-events-none block h-3.5 w-3.5 rounded-full bg-[var(--text-primary)] data-[state=checked]:bg-[var(--accent-primary-ink)] transition-transform translate-x-0.5 data-[state=checked]:translate-x-4'
        )}
      />
    </SwitchPrimitive.Root>
  );
}
