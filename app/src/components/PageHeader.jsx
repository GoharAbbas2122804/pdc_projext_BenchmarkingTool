import { cn } from '../lib/utils';

/**
 * Consistent page header used across every tab.
 * One purpose: title + short description + optional actions.
 */
export function PageHeader({ title, description, icon: Icon, actions, className, children }) {
  return (
    <div className={cn('flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between', className)}>
      <div className="min-w-0 space-y-1">
        <div className="flex items-center gap-3">
          {Icon && (
            <div className="h-10 w-10 rounded-xl bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0 ring-1 ring-[var(--border-accent)]">
              <Icon className="w-5 h-5" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)] truncate">
              {title}
            </h1>
            {description && (
              <p className="text-sm text-[var(--text-secondary)] mt-0.5 max-w-2xl leading-relaxed">
                {description}
              </p>
            )}
          </div>
        </div>
        {children}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0 sm:justify-end">{actions}</div>
      )}
    </div>
  );
}

export function SegmentedControl({ options, value, onChange, disabled, className, size = 'md' }) {
  const pad = size === 'sm' ? 'px-3 py-1 text-xs' : 'px-3.5 py-1.5 text-sm';
  return (
    <div
      className={cn(
        'inline-flex flex-wrap items-center rounded-full p-1 bg-[var(--bg-elevated)] border border-[var(--border-hairline)]',
        className
      )}
      role="radiogroup"
    >
      {options.map((opt) => {
        const id = typeof opt === 'string' ? opt : opt.value;
        const label = typeof opt === 'string' ? opt : opt.label;
        const active = value === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => onChange?.(id)}
            className={cn(
              'rounded-full font-medium capitalize cursor-pointer transition-colors disabled:opacity-45',
              pad,
              active
                ? 'bg-[var(--bg-surface)] font-semibold text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

export function EmptyState({ title, description, action, className }) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center py-10 px-6 rounded-2xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40',
        className
      )}
    >
      <div className="text-base font-semibold text-[var(--text-primary)]">{title}</div>
      {description && <p className="text-sm text-[var(--text-secondary)] mt-1.5 max-w-md">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
