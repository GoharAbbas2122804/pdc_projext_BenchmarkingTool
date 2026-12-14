import { cn } from '../../lib/utils';

export function Progress({ value = 0, max = 100, color = 'var(--accent-primary)', className }) {
  const ratio = Math.max(0, Math.min(1, value / Math.max(1, max)));
  return (
    <div className={cn('w-full h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden', className)}>
      <div
        className="h-full w-full origin-left transition-transform duration-200"
        style={{
          backgroundColor: color,
          transform: `scaleX(${ratio})`,
        }}
      />
    </div>
  );
}
