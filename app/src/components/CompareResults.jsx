import { useState } from 'react';
import { ArrowLeft, Gauge, Play, Trophy } from 'lucide-react';
import { formatMs } from '../utils/export';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';

const METRICS = [
  { key: 'cpu_seq_ms', label: '1 CPU Core', tooltip: 'Sequential single-core time' },
  { key: 'cpu_par_ms', label: 'All CPU Cores', tooltip: 'Parallel multi-core time' },
  { key: 'gpu_kernel_ms', label: 'GPU Kernel', tooltip: 'Shader execution only' },
  { key: 'gpu_total_ms', label: 'GPU End-to-End', tooltip: 'Upload + kernel + readback' },
  { key: 'gpu_speedup_total', label: 'GPU Speedup (total)', tooltip: 'CPU seq ÷ GPU total' },
  { key: 'gpu_speedup_kernel', label: 'GPU Speedup (kernel)', tooltip: 'CPU seq ÷ GPU kernel' },
  { key: 'cpu_efficiency_pct', label: 'CPU Efficiency', tooltip: 'Speedup ÷ core count' },
];

export default function CompareResults({ runs = [], onClose, onNavigate }) {
  const [left, setLeft] = useState(runs[0] || null);
  const [right, setRight] = useState(runs[1] || null);

  if (!left || !right) {
    return (
      <Card className="p-8 text-center">
        <CardHeader>
          <CardTitle>Compare two results</CardTitle>
          <div className="text-xs text-[var(--text-muted)]">Pick two saved runs to compare side by side.</div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col items-center justify-center gap-3 py-4">
            <Gauge className="w-10 h-10 text-[var(--text-muted)]" />
            <p className="text-sm text-[var(--text-secondary)]">
              Need at least 2 saved results. Run a benchmark first.
            </p>
            <Button variant="outline" onClick={() => onNavigate?.('history')} size="sm">
              <ArrowLeft className="w-3.5 h-3.5" /> Go to Saved Results
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const winnerBy = (key, lowerIsBetter = true) => {
    const l = left[key];
    const r = right[key];
    if (l == null || r == null) return null;
    return lowerIsBetter ? (l < r ? 'left' : l > r ? 'right' : 'tie') : l > r ? 'left' : l < r ? 'right' : 'tie';
  };

  return (
    <div className="space-y-4">
      <Card className="p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Gauge className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
          <div>
            <CardTitle className="text-sm">Side-by-Side Comparison</CardTitle>
            <div className="text-[11px] text-[var(--text-secondary)]">Same workload, different hardware or settings</div>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={onClose}>
          <ArrowLeft className="w-3.5 h-3.5" /> Close
        </Button>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 space-y-4">
          <RunCard run={left} side="left" />
        </div>
        <div className="lg:col-span-2 flex flex-col gap-2">
          {METRICS.map(({ key, label, tooltip }) => {
            const l = left[key];
            const r = right[key];
            const win = winnerBy(key, key === 'cpu_efficiency_pct' ? false : true);
            const lStr = l != null ? (key === 'cpu_efficiency_pct' ? `${l.toFixed(0)}%` : formatMs(l)) : '—';
            const rStr = r != null ? (key === 'cpu_efficiency_pct' ? `${r.toFixed(0)}%` : formatMs(r)) : '—';
            const better = win === 'left' ? 'left' : win === 'right' ? 'right' : null;
            return (
              <div
                key={key}
                className={`rounded-xl border p-3 flex flex-col gap-1.5 ${
                  better ? 'bg-[var(--bg-elevated)] border-[var(--border-accent)]' : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] font-medium">
                  <span>{label}</span>
                  {better && <span className={`font-bold ${better === 'left' ? 'text-[var(--accent-emerald)]' : 'text-[var(--accent-primary)]'}`}>{better === 'left' ? '◀' : '▶'}</span>}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className={`text-xs font-mono-num text-[var(--text-secondary)] ${better === 'left' ? 'font-semibold text-[var(--accent-emerald)]' : ''}`}>{lStr}</div>
                  <div className={`text-xs font-mono-num text-[var(--text-secondary)] text-right ${better === 'right' ? 'font-semibold text-[var(--accent-emerald)]' : ''}`}>{rStr}</div>
                </div>
                {tooltip && <div className="text-[11px] text-[var(--text-muted)]">{tooltip}</div>}
              </div>
            );
          })}
          <div className="mt-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
            <div className="text-[11px] text-[var(--text-muted)] font-medium mb-1.5">Verdict</div>
            <div className="text-xs font-semibold">
              {left.task.toUpperCase()} —{' '}
              <span className="text-[var(--text-primary)]">
                {right.gpu_speedup_total > left.gpu_speedup_total ? 'Right run had higher GPU speedup' : left.gpu_speedup_total > right.gpu_speedup_total ? 'Left run had higher GPU speedup' : 'Tie'}
              </span>
            </div>
          </div>
        </div>
        <div className="lg:col-span-5 space-y-4">
          <RunCard run={right} side="right" />
        </div>
      </div>
    </div>
  );
}

function RunCard({ run, side }) {
  return (
    <Card className="p-5 h-full flex flex-col">
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <Trophy className="w-4 h-4 text-[var(--text-muted)]" />
          <div className="min-w-0">
            <div className="text-[11px] text-[var(--text-muted)] font-medium">Side {side}</div>
            <div className="font-semibold text-[var(--text-primary)] truncate">{run.adapter_name}</div>
          </div>
        </div>
        <Badge tone={run.gpu_speedup_total > 1 ? 'emerald' : 'orange'}>{run.gpu_speedup_total.toFixed(1)}x GPU</Badge>
      </CardHeader>
      <CardContent className="flex-1 space-y-3">
        <div className="grid grid-cols-2 gap-2 text-xs font-mono-num">
          <div>
            <div className="text-[var(--text-secondary)]">1 Core</div>
            <div className="text-[var(--text-primary)]">{formatMs(run.cpu_seq_ms)}</div>
          </div>
          <div>
            <div className="text-[var(--text-secondary)]">All Cores</div>
            <div className="text-[var(--text-primary)]">{formatMs(run.cpu_par_ms)}</div>
          </div>
          <div>
            <div className="text-[var(--text-secondary)]">GPU Kernel</div>
            <div className="text-[var(--text-primary)]">{formatMs(run.gpu_kernel_ms)}</div>
          </div>
          <div>
            <div className="text-[var(--text-secondary)]">GPU Total</div>
            <div className="text-[var(--text-primary)]">{formatMs(run.gpu_total_ms)}</div>
          </div>
        </div>
        <div className="pt-2 hairline-t">
          <div className="text-[var(--text-secondary)] text-[10px]">{run.task} · {run.size?.toLocaleString()} items</div>
          <div className="text-[var(--text-secondary)] text-[10px]">{run.threads}T · verified {run.verified ? '✓' : '✗'}</div>
        </div>
      </CardContent>
    </Card>
  );
}
