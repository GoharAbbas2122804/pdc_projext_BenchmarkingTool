import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, Cpu, HardDrive, Thermometer, Zap } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';
import { Progress } from './ui/progress';
import { PageHeader } from './PageHeader';

function MonitorTooltip({ active, payload, label }) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 shadow-lg text-xs">
      <div className="font-semibold text-[var(--text-primary)] mb-1">{label}</div>
      <div className="space-y-1 font-mono-num">
        {payload.map((entry) => (
          <div key={entry.dataKey} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: entry.color }} />
              {entry.name}
            </span>
            <span className="font-semibold text-[var(--text-primary)]">
              {Number(entry.value).toFixed(1)}
              {entry.dataKey === 'gpuTemp' ? '°C' : '%'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function MonitorTab({ sysInfo, telemetry, history = [] }) {
  const memPct = telemetry
    ? (telemetry.memory_used_mb / Math.max(1, telemetry.memory_total_mb)) * 100
    : 0;
  const gpuPct = telemetry?.gpu?.utilization_pct ?? 0;
  const gpuTemp = telemetry?.gpu?.temperature_c ?? 0;
  const avgFreq = telemetry?.avg_freq_mhz ?? sysInfo?.base_frequency_mhz ?? 0;

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Activity}
        title="Live Monitor"
        description="Rolling CPU, memory, and GPU telemetry — the HWInfo-style view for your machine while benches run."
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 space-y-2.5">
          <div className="flex items-center justify-between text-sm font-medium text-[var(--text-secondary)]">
            <span>CPU Usage</span>
            <Cpu className="w-4 h-4 text-[var(--accent-primary)]" />
          </div>
          <div className="flex items-baseline justify-between">
            <span className="font-mono-num text-3xl font-bold text-[var(--text-primary)]">
              {telemetry ? `${telemetry.cpu_usage_pct.toFixed(1)}%` : '—'}
            </span>
            <span className="font-mono-num text-xs text-[var(--text-secondary)]">
              {avgFreq > 0 ? `${(avgFreq / 1000).toFixed(2)} GHz` : ''}
            </span>
          </div>
          <Progress value={telemetry?.cpu_usage_pct ?? 0} color="var(--accent-primary)" />
        </Card>

        <Card className="p-5 space-y-2.5">
          <div className="flex items-center justify-between text-sm font-medium text-[var(--text-secondary)]">
            <span>Memory (RAM)</span>
            <HardDrive className="w-4 h-4 text-[var(--accent-cobalt)]" />
          </div>
          <div className="flex items-baseline justify-between">
            <span className="font-mono-num text-3xl font-bold text-[var(--text-primary)]">
              {telemetry ? `${(telemetry.memory_used_mb / 1024).toFixed(1)}` : '—'}
            </span>
            <span className="font-mono-num text-xs text-[var(--text-secondary)]">
              / {telemetry ? `${(telemetry.memory_total_mb / 1024).toFixed(0)} GB` : '—'}
            </span>
          </div>
          <Progress value={memPct} color="var(--accent-cobalt)" />
        </Card>

        <Card className="p-5 space-y-2.5">
          <div className="flex items-center justify-between text-sm font-medium text-[var(--text-secondary)]">
            <span>GPU Core Load</span>
            <Zap className="w-4 h-4 text-[var(--accent-emerald)]" />
          </div>
          <div className="flex items-baseline justify-between">
            <span className="font-mono-num text-3xl font-bold text-[var(--text-primary)]">
              {telemetry?.gpu ? `${gpuPct.toFixed(0)}%` : 'N/A'}
            </span>
            <span className="font-mono-num text-xs text-[var(--text-secondary)]">
              {telemetry?.gpu
                ? `${telemetry.gpu.memory_used_mb.toFixed(0)}/${telemetry.gpu.memory_total_mb.toFixed(0)} MB`
                : 'No NVIDIA SMI'}
            </span>
          </div>
          <Progress value={gpuPct} color="var(--accent-emerald)" />
        </Card>

        <Card className="p-5 space-y-2.5">
          <div className="flex items-center justify-between text-sm font-medium text-[var(--text-secondary)]">
            <span>GPU Thermal</span>
            <Thermometer className="w-4 h-4 text-[var(--accent-amber)]" />
          </div>
          <div className="flex items-baseline justify-between">
            <span className="font-mono-num text-3xl font-bold text-[var(--text-primary)]">
              {telemetry?.gpu ? `${gpuTemp.toFixed(0)}°C` : '—'}
            </span>
            <span className="font-mono-num text-xs text-[var(--text-secondary)]">
              {telemetry ? `Up ${Math.floor(telemetry.uptime_secs / 60)}m` : ''}
            </span>
          </div>
          <Progress value={gpuTemp} max={100} color="var(--accent-amber)" />
        </Card>
      </div>

      {/* Live Rolling Telemetry Graphs */}
      <Card>
        <Tabs defaultValue="resources">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center">
                <Activity className="w-4 h-4" />
              </div>
              <div>
                <CardTitle>Live System Telemetry</CardTitle>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Real-time CPU, RAM, and GPU utilization over rolling window
                </div>
              </div>
            </div>
            <TabsList>
              <TabsTrigger value="resources">CPU &amp; Memory</TabsTrigger>
              <TabsTrigger value="gpu">GPU &amp; Thermal</TabsTrigger>
            </TabsList>
          </CardHeader>

          <CardContent className="h-72 pt-2">
            <TabsContent value="resources" className="h-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={history}>
                  <defs>
                    <linearGradient id="cpuArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f97316" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#f97316" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--grid-line)" />
                  <XAxis dataKey="time" stroke="var(--text-secondary)" fontSize={11} />
                  <YAxis domain={[0, 100]} stroke="var(--text-secondary)" fontSize={11} unit="%" />
                  <Tooltip content={<MonitorTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="cpu"
                    name="CPU"
                    stroke="#f97316"
                    fill="url(#cpuArea)"
                    strokeWidth={2}
                    isAnimationActive={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="ram"
                    name="RAM"
                    stroke="#2563eb"
                    fill="transparent"
                    strokeWidth={2}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </TabsContent>

            <TabsContent value="gpu" className="h-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={history}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--grid-line)" />
                  <XAxis dataKey="time" stroke="var(--text-secondary)" fontSize={11} />
                  <YAxis domain={[0, 100]} stroke="var(--text-secondary)" fontSize={11} />
                  <Tooltip content={<MonitorTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="gpu"
                    name="GPU Load"
                    stroke="#16a34a"
                    fill="rgba(22,163,74,0.16)"
                    strokeWidth={2}
                    isAnimationActive={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="gpuTemp"
                    name="Temp"
                    stroke="#ea580c"
                    fill="transparent"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </TabsContent>
          </CardContent>
        </Tabs>
      </Card>

      {/* Per-Core Grid */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>Logical CPU Cores ({telemetry?.per_core_pct?.length ?? sysInfo?.logical_threads ?? 0})</CardTitle>
          <span className="text-xs text-[var(--text-secondary)]">Per-thread utilization &amp; clock</span>
        </CardHeader>
        <CardContent className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 pt-1">
          {(telemetry?.per_core_pct || []).map((pct, i) => {
            const freq = telemetry?.per_core_freq_mhz?.[i];
            return (
              <div
                key={i}
                className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[var(--text-secondary)] font-medium">Core {i}</span>
                  <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                    {pct.toFixed(0)}%
                  </span>
                </div>
                <Progress
                  value={pct}
                  color={pct > 80 ? 'var(--accent-primary)' : 'var(--accent-emerald)'}
                  className="h-1.5"
                />
                <div className="font-mono-num text-[10px] text-[var(--text-muted)]">
                  {freq ? `${freq} MHz` : 'Active'}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
