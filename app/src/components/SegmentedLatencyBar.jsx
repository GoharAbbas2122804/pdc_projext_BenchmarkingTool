import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';

const TOTAL_TICKS = 56;

const COLOR_MAP = {
  emerald: 'var(--accent-emerald)',
  cobalt: 'var(--accent-cobalt)',
  amber: 'var(--accent-amber)',
};

export function SegmentedLatencyBar({ rows = [], title = 'Latency comparison', subtitle = 'Lower is better' }) {
  const containerRef = useRef(null);
  const maxVal = Math.max(...rows.map((r) => r.value || 0), 1);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || rows.length === 0) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = gsap.context(() => {
      gsap.from('.seg-tick-active', {
        opacity: 0.15,
        scaleY: 0.4,
        transformOrigin: 'bottom center',
        duration: 0.35,
        stagger: 0.008,
        ease: 'power2.out',
      });
    }, el);

    return () => ctx.revert();
  }, [rows]);

  return (
    <Card ref={containerRef} className="h-full flex flex-col justify-between">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <span className="text-xs text-[var(--text-muted)]">{subtitle}</span>
      </CardHeader>
      <CardContent className="space-y-4 pt-1">
        {rows.map((row) => {
          const ratio = row.value > 0 ? Math.max(0.04, Math.min(1, row.value / maxVal)) : 0;
          const activeCount = Math.round(ratio * TOTAL_TICKS);
          const color = COLOR_MAP[row.tone] || COLOR_MAP.emerald;

          return (
            <div key={row.label} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-[var(--text-primary)]">{row.label}</span>
                  {row.badge && <Badge tone={row.tone}>{row.badge}</Badge>}
                </div>
                <span className="font-mono-num font-medium" style={{ color }}>
                  {row.display}
                </span>
              </div>
              <div
                className="grid gap-[3px] items-center h-5"
                style={{ gridTemplateColumns: `repeat(${TOTAL_TICKS}, minmax(0, 1fr))` }}
                aria-label={`${row.label}: ${row.display}`}
              >
                {Array.from({ length: TOTAL_TICKS }).map((_, idx) => {
                  const active = idx < activeCount;
                  return (
                    <span
                      key={idx}
                      className={active ? 'seg-tick-active h-4 rounded-[1px]' : 'h-4 rounded-[1px]'}
                      style={{
                        backgroundColor: active ? color : 'var(--tick-inactive)',
                      }}
                    />
                  );
                })}
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
