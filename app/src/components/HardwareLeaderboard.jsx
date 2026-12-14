import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { Award, Cpu, Zap } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { formatMs } from '../utils/export';

function SemiGauge({ pct, value, label }) {
  const radius = 32;
  const circumference = Math.PI * radius;
  const hasValue = pct > 0;
  const clamped = hasValue ? Math.max(0.05, Math.min(1, pct)) : 0;
  const offset = circumference * (1 - clamped);

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-28 h-16 flex items-end justify-center">
        <svg viewBox="0 0 80 46" className="w-full h-full overflow-visible" aria-hidden="true">
          <path
            d="M 8 40 A 32 32 0 0 1 72 40"
            fill="none"
            stroke="var(--border-hairline)"
            strokeWidth="6"
            strokeLinecap="round"
          />
          {hasValue && (
            <path
              d="M 8 40 A 32 32 0 0 1 72 40"
              fill="none"
              stroke="var(--accent-primary)"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={offset}
              className="gauge-arc"
            />
          )}
        </svg>
        <span className="absolute bottom-0 font-mono-num text-base font-bold text-[var(--text-primary)]">
          {value}
        </span>
      </div>
      <span className="text-xs text-[var(--text-secondary)] mt-1">{label}</span>
    </div>
  );
}

export function HardwareLeaderboard({ sysInfo, result }) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !result) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = gsap.context(() => {
      gsap.from('.gauge-arc', {
        strokeDashoffset: 110,
        duration: 0.6,
        stagger: 0.08,
        ease: 'power2.out',
      });
    }, el);
    return () => ctx.revert();
  }, [result]);

  const adapters = sysInfo?.adapters?.filter((a) => a.device_type !== 'Cpu').slice(0, 3) || [];

  const gpuEff = result ? Math.min(1, result.gpu_speedup_kernel / 10) : 0;
  const cpuEff = result ? Math.min(1, result.cpu_efficiency_pct / 100) : 0;

  return (
    <Card ref={ref} className="h-full flex flex-col justify-between">
      <CardHeader className="pb-2">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
            <Award className="w-4 h-4" />
          </div>
          <div>
            <CardTitle>Hardware Ranking</CardTitle>
            <div className="text-[11px] text-[var(--text-secondary)]">Detected compute devices</div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 pt-2 flex-1 flex flex-col justify-between">
        <div className="grid grid-cols-3 gap-2 py-2 border-b border-[var(--border-subtle)]">
          <SemiGauge
            pct={gpuEff}
            value={result ? `${result.gpu_speedup_kernel.toFixed(1)}x` : '—'}
            label="GPU Gain"
          />
          <SemiGauge
            pct={cpuEff}
            value={result ? `${result.cpu_efficiency_pct.toFixed(0)}%` : '—'}
            label="CPU Eff"
          />
          <SemiGauge
            pct={result ? (result.verified ? 1 : 0.2) : 0}
            value={result ? (result.verified ? '100%' : 'Check') : 'FP32'}
            label="Accuracy"
          />
        </div>

        <div className="space-y-2">
          {adapters.map((a, idx) => (
            <div
              key={`${a.index}-${a.name}`}
              className="flex items-center justify-between gap-2.5 rounded-lg bg-[var(--bg-elevated)] px-3 py-2"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="h-7 w-7 rounded-md flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: idx === 0 ? 'var(--accent-primary-soft)' : 'var(--accent-cobalt-soft)',
                    color: idx === 0 ? 'var(--accent-primary)' : 'var(--accent-cobalt)',
                  }}
                >
                  <Zap className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[var(--text-primary)] truncate">{a.name}</div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    {a.device_type === 'DiscreteGpu' ? 'Discrete GPU' : 'Integrated GPU'} ({a.backend})
                  </div>
                </div>
              </div>
              <span className="font-mono-num text-xs font-semibold text-[var(--accent-emerald)] shrink-0">
                {result && result.adapter_name === a.name ? formatMs(result.gpu_kernel_ms) : `#${idx + 1}`}
              </span>
            </div>
          ))}

          {sysInfo && (
            <div className="flex items-center justify-between gap-2.5 rounded-lg bg-[var(--bg-elevated)] px-3.5 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-8 w-8 rounded-lg bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] flex items-center justify-center shrink-0">
                  <Cpu className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[var(--text-primary)] truncate">{sysInfo.cpu_brand}</div>
                  <div className="text-xs text-[var(--text-secondary)]">{sysInfo.logical_threads} logical cores</div>
                </div>
              </div>
              <span className="font-mono-num text-xs font-semibold text-[var(--text-secondary)] shrink-0">
                {result ? formatMs(result.cpu_par_ms) : 'CPU'}
              </span>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
