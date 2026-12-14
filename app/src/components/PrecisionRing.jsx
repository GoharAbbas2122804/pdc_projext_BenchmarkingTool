import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';

const SEGMENTS = 72;

export function PrecisionRing({
  title = 'Speedup profile',
  centerValue = '—',
  centerLabel = 'GPU vs CPU',
  items = [],
}) {
  const ringRef = useRef(null);

  useEffect(() => {
    const el = ringRef.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = gsap.context(() => {
      gsap.from('.ring-tick', {
        opacity: 0.1,
        duration: 0.4,
        stagger: 0.006,
        ease: 'power2.out',
      });
    }, el);

    return () => ctx.revert();
  }, [centerValue]);

  const totalWeight = items.reduce((sum, i) => sum + (i.weight || 1), 0) || 1;
  const tickColors = [];
  items.forEach((item) => {
    const count = Math.round(((item.weight || 1) / totalWeight) * SEGMENTS);
    for (let k = 0; k < count && tickColors.length < SEGMENTS; k++) {
      tickColors.push(item.color);
    }
  });
  while (tickColors.length < SEGMENTS) {
    tickColors.push(items[items.length - 1]?.color || 'var(--tick-inactive)');
  }

  return (
    <Card ref={ringRef} className="h-full flex flex-col justify-between">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col items-center justify-between gap-4 flex-1">
        <div className="relative w-44 h-44 flex items-center justify-center my-auto">
          <svg viewBox="0 0 180 180" className="w-full h-full" aria-hidden="true">
            {tickColors.map((color, idx) => {
              const angle = (idx / SEGMENTS) * 360 - 90;
              const rad = (angle * Math.PI) / 180;
              const r1 = 62;
              const r2 = 80;
              const x1 = 90 + r1 * Math.cos(rad);
              const y1 = 90 + r1 * Math.sin(rad);
              const x2 = 90 + r2 * Math.cos(rad);
              const y2 = 90 + r2 * Math.sin(rad);
              return (
                <line
                  key={idx}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={color}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  className="ring-tick"
                />
              );
            })}
            <circle
              cx="90"
              cy="90"
              r="52"
              fill="var(--bg-elevated)"
              stroke="var(--border-hairline)"
              strokeWidth="1"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
            <span className="font-mono-num text-2xl font-semibold text-[var(--text-primary)] tracking-tight">
              {centerValue}
            </span>
            <span className="text-[11px] text-[var(--text-secondary)] mt-0.5">{centerLabel}</span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 w-full">
          {items.map((item) => (
            <div
              key={item.label}
              className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-2.5 py-2"
            >
              <div className="text-[11px] text-[var(--text-secondary)] truncate">{item.label}</div>
              <div className="font-mono-num text-xs font-semibold text-[var(--text-primary)] mt-0.5 truncate">
                {item.value}
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
