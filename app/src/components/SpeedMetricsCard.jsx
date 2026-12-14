import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import NumberFlow from '@number-flow/react';
import { ArrowDownRight, ArrowUpRight, BarChart3 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';

function MetricColumn({
  label,
  value,
  unit,
  delta,
  positive = true,
  baselineLabel = 'Baseline',
  currentLabel = 'Measured',
}) {
  const numeric = typeof value === 'number' && Number.isFinite(value);

  return (
    <div className="space-y-3 px-4 first:pl-0 last:pr-0">
      <div className="flex items-center justify-between text-sm text-[var(--text-secondary)] font-medium">
        <span>{label}</span>
        {positive ? (
          <ArrowUpRight className="w-4 h-4 text-[var(--accent-emerald)]" />
        ) : (
          <ArrowDownRight className="w-4 h-4 text-[var(--accent-primary)]" />
        )}
      </div>

      <div className="flex items-baseline gap-1.5">
        <span className="font-mono-num text-3xl font-bold tracking-tight text-[var(--text-primary)]">
          {numeric ? (
            <NumberFlow value={value} format={{ maximumFractionDigits: 2, minimumFractionDigits: 0 }} />
          ) : (
            value
          )}
        </span>
        {unit && <span className="text-sm font-medium text-[var(--text-secondary)]">{unit}</span>}
      </div>

      <div className="grid grid-cols-2 gap-2 items-end pt-1">
        <div>
          <div className="text-xs text-[var(--text-muted)] mb-1">{baselineLabel}</div>
          <div
            className="h-10 rounded-lg border border-[var(--border-subtle)]"
            style={{ background: 'var(--hatch-bg)' }}
          />
        </div>
        <div>
          <div className="text-xs text-[var(--text-muted)] mb-1">{currentLabel}</div>
          <div
            className="gsap-gain-bar h-12 rounded-lg flex items-center justify-center text-sm font-semibold text-white font-mono-num origin-bottom"
            style={{
              backgroundColor: positive ? 'var(--accent-emerald)' : 'var(--accent-primary)',
            }}
          >
            {delta}
          </div>
        </div>
      </div>
    </div>
  );
}

export function SpeedMetricsCard({ result, threads }) {
  const cardRef = useRef(null);

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = gsap.context(() => {
      gsap.from('.gsap-gain-bar', {
        scaleY: 0.25,
        opacity: 0.4,
        duration: 0.45,
        stagger: 0.07,
        ease: 'power3.out',
      });
    }, el);

    return () => ctx.revert();
  }, [result]);

  const gpuMs = result ? result.gpu_kernel_ms : null;
  const cpuParMs = result ? result.cpu_par_ms : null;
  const cpuSeqMs = result ? result.cpu_seq_ms : null;
  const speedup = result ? result.gpu_speedup_total : null;

  return (
    <Card ref={cardRef}>
      <CardHeader className="pb-3">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <CardTitle>Speed Metrics</CardTitle>
            <div className="text-xs text-[var(--text-secondary)]">
              Hardware execution latency &amp; throughput across CPU and GPU
            </div>
          </div>
        </div>
      </CardHeader>
      <CardContent className="pt-2">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-[var(--border-subtle)] gap-y-5">
          <MetricColumn
            label="Graphics Card (GPU)"
            value={gpuMs !== null ? Number(gpuMs.toFixed(2)) : '—'}
            unit={gpuMs !== null ? 'ms' : ''}
            delta={result ? `${result.gpu_speedup_kernel.toFixed(1)}x` : 'Ready'}
            positive={true}
            baselineLabel="CPU 1-Core"
            currentLabel="GPU Kernel"
          />
          <MetricColumn
            label={`All CPU Cores (${result?.threads ?? threads})`}
            value={cpuParMs !== null ? Number(cpuParMs.toFixed(2)) : '—'}
            unit={cpuParMs !== null ? 'ms' : ''}
            delta={result ? `${result.cpu_speedup.toFixed(1)}x` : 'Ready'}
            positive={result ? result.cpu_speedup >= 1.2 : true}
            baselineLabel="1 Core"
            currentLabel="Multi-Core"
          />
          <MetricColumn
            label="Single CPU Core"
            value={cpuSeqMs !== null ? Number(cpuSeqMs.toFixed(2)) : '—'}
            unit={cpuSeqMs !== null ? 'ms' : ''}
            delta={result ? '1.0x' : 'Base'}
            positive={false}
            baselineLabel="Reference"
            currentLabel="Sequential"
          />
          <MetricColumn
            label="Throughput"
            value={
              result
                ? Number((result.gflops >= 1 ? result.gflops : result.bandwidth_gb_s).toFixed(1))
                : '—'
            }
            unit={result ? (result.gflops >= 1 ? 'GF/s' : 'GB/s') : ''}
            delta={speedup !== null ? `${speedup.toFixed(1)}x` : 'Ready'}
            positive={true}
            baselineLabel="Target"
            currentLabel="Total Gain"
          />
        </div>
      </CardContent>
    </Card>
  );
}
