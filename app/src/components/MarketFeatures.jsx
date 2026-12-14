import {
  Award,
  BarChart,
  Clock,
  Gauge,
  LineChart,
  Palette,
  Settings,
  Share2,
  Shield,
  Thermometer,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';

/**
 * Market-inspired feature map for the PDC semester project.
 * Sourced from patterns in Geekbench, Cinebench, 3DMark, AIDA64, FurMark, HWInfo, PassMark.
 */
const FEATURES = [
  {
    icon: Gauge,
    title: 'Composite scores',
    status: 'partial',
    blurb: 'Single/multi-core scores (CPU-Z style) with clear units — next: percentile vs reference CPUs.',
  },
  {
    icon: Thermometer,
    title: 'Thermal & stability',
    status: 'partial',
    blurb: 'Stress Lab streams GFLOPS + temps. Market tools also flag throttling and clock drop.',
  },
  {
    icon: LineChart,
    title: 'Scaling & crossover',
    status: 'done',
    blurb: 'Size/thread sweeps find GPU tipping points — mirrors how labs teach Amdahl & Roofline.',
  },
  {
    icon: Zap,
    title: 'PCIe-aware GPU timing',
    status: 'done',
    blurb: 'Kernel-only vs end-to-end (upload/compute/readback) like real GPU profilers.',
  },
  {
    icon: Share2,
    title: 'Export & compare',
    status: 'partial',
    blurb: 'CSV/JSON/MD/PDF + compare overlay. Missing: shareable result links / class leaderboard.',
  },
  {
    icon: Shield,
    title: 'Security & validation',
    status: 'planned',
    blurb: 'Secure boot verification, result integrity checks, and baseline protection.',
  },
  {
    icon: Clock,
    title: 'Real-time monitoring',
    status: 'partial',
    blurb: 'Live GFLOPS, temperature, and utilization monitoring during sustained loads.',
  },
  {
    icon: Settings,
    title: 'Customizable profiles',
    status: 'planned',
    blurb: 'Save/load benchmark profiles and preset configurations for different workloads.',
  },
  {
    icon: Palette,
    title: 'Visual themes',
    status: 'planned',
    blurb: 'Custom color schemes, dark/light modes, and personalized UI themes.',
  },
  {
    icon: Award,
    title: 'Leaderboard & rankings',
    status: 'planned',
    blurb: 'Class leaderboards, percentile rankings, and comparison against reference hardware.',
  },
  {
    icon: BarChart,
    title: 'Performance breakdown',
    status: 'partial',
    blurb: 'Detailed FLOPS breakdown by operation type: matrix multiply, reduction, stencil, and image processing.',
  },
  {
    icon: TrendingUp,
    title: 'Version tracking',
    status: 'partial',
    blurb: 'Hardware/software version tracking for reproducible results and compatibility notes.',
  },
];

const STATUS = {
  done: { tone: 'emerald', label: 'Shipped' },
  partial: { tone: 'orange', label: 'In app' },
  planned: { tone: 'cobalt', label: 'Roadmap' },
};

export default function MarketFeatures() {
  const completeness = FEATURES.reduce((acc, f) => {
    if (f.status === 'done') acc.done++;
    if (f.status === 'partial') acc.partial++;
    if (f.status === 'planned') acc.planned++;
    return acc;
  }, { done: 0, partial: 0, planned: 0 });

  const total = FEATURES.length;
  const percentage = Math.round((completeness.done / total) * 100);

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <div>
            <CardTitle>Market-level completeness</CardTitle>
            <div className="text-xs text-[var(--text-secondary)]">
              {percentage}% complete · {completeness.done} shipped · {completeness.partial} in app · {completeness.planned} roadmap
            </div>
          </div>
          <Badge tone="neutral">
            {completeness.done}/{total} shipped
          </Badge>
        </div>
        <div className="text-xs text-[var(--text-secondary)] mt-0.5">
          How Vectra maps to Geekbench, Cinebench, 3DMark, AIDA64, FurMark, and HWInfo
        </div>
      </CardHeader>
      <CardContent className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 pt-2">
        {FEATURES.map(({ icon: Icon, title, status, blurb }) => (
          <div
            key={title}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="h-8 w-8 rounded-lg bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)] flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4" />
                </div>
                <span className="text-sm font-semibold text-[var(--text-primary)] truncate">{title}</span>
              </div>
              <Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge>
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{blurb}</p>
          </div>
        ))}
      </CardContent>

      <div className="mx-5 mb-5 p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
        <div className="text-sm text-[var(--text-primary)] font-medium mb-2.5">Progress Summary</div>
        <div className="space-y-2">
          {FEATURES.map((f) => {
            const ratio = f.status === 'done' ? 1 : f.status === 'partial' ? 0.6 : 0.3;
            return (
              <div key={f.title} className="flex items-center gap-3">
                <span className="text-[var(--text-secondary)] text-xs w-40 shrink-0 truncate">{f.title}</span>
                <div className="flex-1 h-1.5 rounded-full bg-[var(--bg-surface)] overflow-hidden">
                  <div
                    className="h-full w-full rounded-full bg-[var(--accent-primary)] origin-left transition-transform duration-300"
                    style={{ transform: `scaleX(${ratio})` }}
                  />
                </div>
                <span className="text-xs font-medium text-[var(--text-secondary)] w-16 text-right shrink-0">
                  {STATUS[f.status].label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </Card>
  );
}
