import { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Flame, Play, Square, Thermometer, Zap } from 'lucide-react';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { Progress } from './ui/progress';
import { useToast } from './ui/use-toast';
import { PageHeader, SegmentedControl } from './PageHeader';

const TARGETS = [
  { id: 'cpu', label: 'CPU All Cores', desc: 'Sustained Rayon FP32 matrix load' },
  { id: 'gpu', label: 'GPU Compute', desc: 'Continuous WebGPU 512×512 shader load' },
  { id: 'both', label: 'CPU + GPU Combined', desc: 'Maximum full-system stress load' },
];

const DURATIONS = [10, 20, 30, 60];

export default function StressTab({ sysInfo, selectedAdapter, isBusy, setBusy, onLiveTelemetry }) {
  const [target, setTarget] = useState('cpu');
  const [duration, setDuration] = useState(10);
  const threads = sysInfo?.logical_threads || 8;
  const [ticks, setTicks] = useState([]);
  const [latestTick, setLatestTick] = useState(null);
  const [summary, setSummary] = useState(null);
  const [err, setErr] = useState(null);
  const { toast } = useToast();

  useEffect(() => {
    if (!window.pdcApi?.onEvent) return;
    const unsub = window.pdcApi.onEvent((ev) => {
      if (ev.type === 'stress_tick') {
        const point = {
          sec: `${ev.elapsed_secs.toFixed(1)}s`,
          elapsed: ev.elapsed_secs,
          gflops: Number(ev.gflops.toFixed(2)),
          cpu: Number(ev.telemetry.cpu_usage_pct.toFixed(1)),
          gpu: Number((ev.telemetry.gpu?.utilization_pct ?? 0).toFixed(1)),
          temp: Number((ev.telemetry.gpu?.temperature_c ?? 0).toFixed(0)),
          iterations: ev.iterations,
        };
        setLatestTick(point);
        setTicks((prev) => [...prev.slice(-80), point]);
        if (ev.telemetry && onLiveTelemetry) {
          onLiveTelemetry(ev.telemetry);
        }
      }
    });
    return unsub;
  }, [onLiveTelemetry]);

  const startStress = async () => {
    if (!window.pdcApi || isBusy) return;
    setBusy(true);
    setErr(null);
    setTicks([]);
    setLatestTick(null);
    setSummary(null);
    try {
      const args = [
        'stress',
        '--target',
        target,
        '--duration-secs',
        String(duration),
        '--threads',
        String(threads),
      ];
      if (selectedAdapter !== null && selectedAdapter !== undefined) {
        args.push('--adapter', String(selectedAdapter));
      }
      const res = await window.pdcApi.startStream(args);
      if (!res.cancelled && res.result) {
        setSummary(res.result);
        toast('Stress test complete', {
          description: `${res.result.avg_gflops.toFixed(1)} GF/s avg over ${res.result.total_iterations} dispatches`,
          duration: 3000,
        });
      }
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const stopStress = async () => {
    if (window.pdcApi) {
      await window.pdcApi.cancelStream();
    }
  };

  const progressPct = latestTick ? Math.min(100, (latestTick.elapsed / duration) * 100) : 0;

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Flame}
        title="Stress Lab"
        description="FurMark-style sustained load — watch GFLOPS, utilization, and GPU thermals under pressure."
        actions={
          <>
            <SegmentedControl
              value={String(duration)}
              onChange={(v) => setDuration(Number(v))}
              options={DURATIONS.map((d) => ({ value: String(d), label: `${d}s` }))}
              disabled={isBusy}
              size="sm"
            />
            {isBusy && (
              <Button variant="danger" size="lg" onClick={stopStress}>
                <Square className="w-4 h-4" />
                Stop
              </Button>
            )}
            <Button variant="primary" size="lg" onClick={startStress} disabled={isBusy}>
              <Play className="w-4 h-4" />
              {isBusy ? 'Stressing…' : 'Start Stress'}
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {TARGETS.map((t) => {
          const active = target === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTarget(t.id)}
              disabled={isBusy}
              className="text-left rounded-xl px-4 py-3.5 border transition-colors cursor-pointer"
              style={{
                backgroundColor: active ? 'var(--accent-primary-soft)' : 'var(--bg-surface)',
                borderColor: active ? 'var(--border-accent)' : 'var(--border-hairline)',
              }}
            >
              <div className="text-sm font-semibold text-[var(--text-primary)]">{t.label}</div>
              <div className="text-xs text-[var(--text-secondary)] mt-0.5">{t.desc}</div>
            </button>
          );
        })}
      </div>

      {isBusy && (
        <Card className="p-4 space-y-1.5">
          <div className="flex justify-between text-xs font-mono-num text-[var(--accent-primary)]">
            <span>Elapsed {latestTick ? `${latestTick.elapsed.toFixed(1)}s` : '0.0s'} / {duration}s</span>
            <span>{latestTick ? `${latestTick.iterations} dispatches` : 'Warming up...'}</span>
          </div>
          <Progress value={progressPct} color="var(--accent-primary)" />
        </Card>
      )}

      {err && (
        <Card className="px-4 py-2.5 text-xs border-[var(--accent-bad)] text-[var(--accent-bad)]">
          {err}
        </Card>
      )}

      {/* Live Stress Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>Live Compute Rate</span>
            <Flame className="w-4 h-4 text-[var(--accent-primary)]" />
          </div>
          <div className="font-mono-num text-2xl font-semibold mt-1 text-[var(--text-primary)]">
            {latestTick ? `${latestTick.gflops.toFixed(1)}` : summary ? `${summary.avg_gflops.toFixed(1)}` : '—'}
            <span className="text-xs font-normal text-[var(--text-secondary)] ml-1">GF/s</span>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>CPU Load</span>
            <Badge tone="orange">{threads} Cores</Badge>
          </div>
          <div className="font-mono-num text-2xl font-semibold mt-1 text-[var(--text-primary)]">
            {latestTick ? `${latestTick.cpu.toFixed(0)}%` : summary ? `${summary.peak_cpu_pct.toFixed(0)}%` : '—'}
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>GPU Load</span>
            <Zap className="w-4 h-4 text-[var(--accent-emerald)]" />
          </div>
          <div className="font-mono-num text-2xl font-semibold mt-1 text-[var(--text-primary)]">
            {latestTick ? `${latestTick.gpu.toFixed(0)}%` : summary ? `${summary.peak_gpu_pct.toFixed(0)}%` : '—'}
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>GPU Temp</span>
            <Thermometer className="w-4 h-4 text-[var(--accent-amber)]" />
          </div>
          <div className="font-mono-num text-2xl font-semibold mt-1 text-[var(--text-primary)]">
            {latestTick && latestTick.temp > 0
              ? `${latestTick.temp}°C`
              : summary && summary.peak_gpu_temp_c > 0
                ? `${summary.peak_gpu_temp_c.toFixed(0)}°C`
                : '—'}
          </div>
        </Card>
      </div>

      {/* Live Stream Chart */}
      <Card>
        <CardHeader>
          <CardTitle>Live Stress Output &amp; Load</CardTitle>
          <span className="text-xs text-[var(--text-secondary)]">
            {summary
              ? `Completed: ${summary.total_iterations} dispatches, ${summary.avg_gflops.toFixed(1)} GF/s avg`
              : 'Streams live telemetry while running'}
          </span>
        </CardHeader>
        <CardContent className="h-72 pt-2">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={ticks}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--grid-line)" />
              <XAxis dataKey="sec" stroke="var(--text-secondary)" fontSize={11} />
              <YAxis stroke="var(--text-secondary)" fontSize={11} />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                  fontSize: 12,
                  borderRadius: 8,
                }}
              />
              <Area
                type="monotone"
                dataKey="gflops"
                name="GFLOPS"
                stroke="#f97316"
                fill="rgba(249,115,22,0.18)"
                strokeWidth={2}
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="cpu"
                name="CPU %"
                stroke="#2563eb"
                fill="transparent"
                strokeWidth={2}
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="gpu"
                name="GPU %"
                stroke="#16a34a"
                fill="transparent"
                strokeWidth={2}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    </div>
  );
}
