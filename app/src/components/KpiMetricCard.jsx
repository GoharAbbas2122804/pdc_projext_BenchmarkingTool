import { motion, useReducedMotion } from 'motion/react';
import { Card } from './ui/card';
import { cn } from '../lib/utils';

const TONE_MAP = {
  emerald: {
    iconBg: 'bg-[var(--accent-emerald-soft)] text-[var(--accent-primary)]',
    statusText: 'text-[var(--accent-primary)]',
    ring: 'border-[var(--border-emerald)]',
  },
  cobalt: {
    iconBg: 'bg-[var(--accent-cobalt-soft)] text-[var(--accent-cobalt)]',
    statusText: 'text-[var(--text-secondary)]',
    ring: '',
  },
  amber: {
    iconBg: 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]',
    statusText: 'text-[var(--text-muted)]',
    ring: '',
  },
  neutral: {
    iconBg: 'bg-[var(--bg-pill)] text-[var(--text-secondary)]',
    statusText: 'text-[var(--text-muted)]',
    ring: '',
  },
};

export function KpiMetricCard({ icon: Icon, label, value, unit, status, tone = 'neutral', delay = 0 }) {
  const reduced = useReducedMotion();
  const styles = TONE_MAP[tone] || TONE_MAP.neutral;

  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      <Card className={cn('px-4 py-3.5 flex items-center justify-between gap-3', styles.ring)}>
        <div className="flex items-center gap-3 min-w-0">
          <div className={cn('h-10 w-10 rounded-full flex items-center justify-center shrink-0', styles.iconBg)}>
            <Icon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs text-[var(--text-secondary)] truncate">{label}</div>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="font-mono-num text-xl font-semibold tracking-tight text-[var(--text-primary)]">
                {value}
              </span>
              {unit && <span className="text-xs text-[var(--text-muted)]">{unit}</span>}
            </div>
          </div>
        </div>
        {status && (
          <span className={cn('text-[11px] font-medium shrink-0', styles.statusText)}>
            {status}
          </span>
        )}
      </Card>
    </motion.div>
  );
}
