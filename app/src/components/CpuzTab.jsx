import { useState } from 'react';
import { Cpu, HardDrive, Layers, Monitor, Play, ShieldCheck, Zap } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Progress } from './ui/progress';
import { PageHeader } from './PageHeader';

function SpecRow({ label, value }) {
  return (
    <div className="flex items-center justify-between py-2.5 border-b border-[var(--border-subtle)] last:border-b-0 text-sm">
      <span className="text-[var(--text-secondary)]">{label}</span>
      <span className="font-mono-num font-medium text-[var(--text-primary)] text-right">{value ?? '—'}</span>
    </div>
  );
}

export default function CpuzTab({ sysInfo, telemetry, isBusy, setBusy }) {
  const [cpuzScore, setCpuzScore] = useState(null);
  const [err, setErr] = useState(null);
  const threads = sysInfo?.logical_threads || 8;

  const runCpuzScore = async () => {
    if (!window.pdcApi || isBusy) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await window.pdcApi.runOnce(['cpuz', '--threads', String(threads)]);
      setCpuzScore(res);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const memPct = telemetry
    ? (telemetry.memory_used_mb / Math.max(1, telemetry.memory_total_mb)) * 100
    : 0;

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Cpu}
        title="CPU-Z Inspector"
        description="Processor, cache, board, memory, and GPU limits — plus single/multi-thread scores like CPU-Z Bench."
      />

      <Card>
        <Tabs defaultValue="cpu">
          <CardHeader className="pb-3 flex-col items-stretch sm:flex-row sm:items-center gap-3">
            <div className="min-w-0">
              <CardTitle>Hardware inventory</CardTitle>
              <div className="text-xs text-[var(--text-secondary)]">
                Switch tabs for CPU, board, memory, graphics, and bench scores
              </div>
            </div>

            <TabsList className="w-full sm:w-auto justify-start">
              <TabsTrigger value="cpu">CPU</TabsTrigger>
              <TabsTrigger value="board">Mainboard</TabsTrigger>
              <TabsTrigger value="memory">Memory</TabsTrigger>
              <TabsTrigger value="graphics">Graphics</TabsTrigger>
              <TabsTrigger value="bench">Bench</TabsTrigger>
            </TabsList>
          </CardHeader>

          <CardContent className="pt-2">
            {/* CPU Tab */}
            <TabsContent value="cpu" className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl bg-[var(--bg-elevated)] p-4 border border-[var(--border-subtle)]">
                <div className="text-xs font-semibold text-[var(--text-primary)] mb-2">Processor</div>
                <SpecRow label="Name" value={sysInfo?.cpu_brand} />
                <SpecRow label="Vendor" value={sysInfo?.cpu_vendor} />
                <SpecRow label="Architecture" value={sysInfo?.arch} />
                <SpecRow
                  label="Base / Live Clock"
                  value={`${sysInfo?.base_frequency_mhz ?? 0} MHz / ${telemetry?.avg_freq_mhz ?? 0} MHz`}
                />
                <SpecRow
                  label="Cores / Threads"
                  value={`${sysInfo?.physical_cores ?? 0} Cores / ${sysInfo?.logical_threads ?? 0} Threads`}
                />
              </div>

              <div className="rounded-xl bg-[var(--bg-elevated)] p-4 border border-[var(--border-subtle)] space-y-4">
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)] mb-2">Cache</div>
                  <SpecRow
                    label="L2 Cache"
                    value={sysInfo?.l2_cache_kb ? `${sysInfo.l2_cache_kb} KB` : 'Per-core unified'}
                  />
                  <SpecRow
                    label="L3 Cache"
                    value={sysInfo?.l3_cache_kb ? `${(sysInfo.l3_cache_kb / 1024).toFixed(1)} MB` : 'Shared'}
                  />
                </div>

                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)] mb-2">Instructions</div>
                  <div className="flex flex-wrap gap-1.5">
                    {(sysInfo?.isa_flags || []).map((flag) => (
                      <Badge key={flag} tone="orange">
                        {flag}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>
            </TabsContent>

            {/* Mainboard & OS Tab */}
            <TabsContent value="board" className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl bg-[var(--bg-elevated)] p-4 border border-[var(--border-subtle)]">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)] mb-2">
                  <Layers className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  Motherboard
                </div>
                <SpecRow label="Manufacturer" value={sysInfo?.board_vendor} />
                <SpecRow label="Model" value={sysInfo?.board_name} />
                <SpecRow label="Host" value={sysInfo?.host_name} />
              </div>

              <div className="rounded-xl bg-[var(--bg-elevated)] p-4 border border-[var(--border-subtle)]">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)] mb-2">
                  <Monitor className="w-3.5 h-3.5 text-[var(--accent-cobalt)]" />
                  Operating System
                </div>
                <SpecRow label="OS" value={sysInfo?.os_name} />
                <SpecRow label="Kernel" value={sysInfo?.kernel_version} />
                <SpecRow
                  label="Uptime"
                  value={telemetry ? `${Math.floor(telemetry.uptime_secs / 60)} min` : '—'}
                />
              </div>
            </TabsContent>

            {/* Memory Tab */}
            <TabsContent value="memory" className="space-y-4">
              <div className="rounded-xl bg-[var(--bg-elevated)] p-4 border border-[var(--border-subtle)] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                    <HardDrive className="w-4 h-4 text-[var(--accent-cobalt)]" />
                    System Memory Allocation
                  </div>
                  <span className="font-mono-num text-xs font-semibold text-[var(--text-primary)]">
                    {memPct.toFixed(1)}% used
                  </span>
                </div>
                <Progress value={memPct} color="var(--accent-cobalt)" />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                  <div>
                    <SpecRow
                      label="Total RAM"
                      value={sysInfo ? `${(sysInfo.total_memory_mb / 1024).toFixed(2)} GB` : '—'}
                    />
                    <SpecRow
                      label="Used RAM"
                      value={telemetry ? `${(telemetry.memory_used_mb / 1024).toFixed(2)} GB` : '—'}
                    />
                  </div>
                  <div>
                    <SpecRow
                      label="Total Swap"
                      value={sysInfo ? `${(sysInfo.total_swap_mb / 1024).toFixed(2)} GB` : '—'}
                    />
                    <SpecRow
                      label="Used Swap"
                      value={telemetry ? `${(telemetry.swap_used_mb / 1024).toFixed(2)} GB` : '—'}
                    />
                  </div>
                </div>
              </div>
            </TabsContent>

            {/* Graphics Tab */}
            <TabsContent value="graphics" className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(sysInfo?.adapters || []).map((a) => (
                <div
                  key={`${a.index}-${a.name}`}
                  className="rounded-xl bg-[var(--bg-elevated)] p-4 border border-[var(--border-subtle)]"
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Zap className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                      <span className="text-xs font-semibold text-[var(--text-primary)] truncate">{a.name}</span>
                    </div>
                    <Badge tone={a.device_type === 'DiscreteGpu' ? 'emerald' : 'neutral'}>{a.backend}</Badge>
                  </div>
                  <SpecRow label="Type" value={a.device_type} />
                  <SpecRow label="Driver" value={a.driver || 'System'} />
                  <SpecRow label="Vendor / Device" value={`0x${a.vendor.toString(16)} / 0x${a.device.toString(16)}`} />
                  <SpecRow label="Max Workgroup X" value={a.max_workgroup_size_x} />
                  <SpecRow label="Max Invocations" value={a.max_compute_invocations} />
                  <SpecRow label="Max Buffer" value={`${a.max_buffer_mb} MB`} />
                </div>
              ))}
            </TabsContent>

            {/* CPU-Z Bench Tab */}
            <TabsContent value="bench" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[var(--bg-elevated)] p-5 border border-[var(--border-subtle)]">
                <div>
                  <div className="text-base font-semibold text-[var(--text-primary)]">
                    CPU Single &amp; Multi-Thread Score
                  </div>
                  <div className="text-sm text-[var(--text-secondary)] mt-0.5">
                    Measures 1-core speed vs all {threads} cores working together (CPU-Z style)
                  </div>
                </div>
                <Button variant="primary" size="lg" onClick={runCpuzScore} disabled={isBusy}>
                  <Play className="w-4 h-4" />
                  {isBusy ? 'Benchmarking...' : 'Bench CPU'}
                </Button>
              </div>

              {err && <div className="text-xs text-[var(--accent-bad)]">{err}</div>}

              {cpuzScore && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="rounded-xl bg-[var(--bg-elevated)] p-4 border border-[var(--border-subtle)] space-y-2">
                    <div className="text-xs text-[var(--text-secondary)]">Single Thread</div>
                    <div className="font-mono-num text-3xl font-semibold text-[var(--accent-primary)]">
                      {cpuzScore.single_score.toLocaleString()}
                    </div>
                    <Progress value={Math.min(100, (cpuzScore.single_score / cpuzScore.multi_score) * 100)} color="var(--accent-primary)" />
                    <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                      {cpuzScore.single_ms.toFixed(1)} ms
                    </div>
                  </div>

                  <div className="rounded-xl bg-[var(--bg-elevated)] p-4 border border-[var(--border-subtle)] space-y-2">
                    <div className="text-xs text-[var(--text-secondary)]">Multi Thread ({cpuzScore.threads}T)</div>
                    <div className="font-mono-num text-3xl font-semibold text-[var(--accent-emerald)]">
                      {cpuzScore.multi_score.toLocaleString()}
                    </div>
                    <Progress value={100} color="var(--accent-emerald)" />
                    <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                      {cpuzScore.multi_ms.toFixed(1)} ms equiv
                    </div>
                  </div>

                  <div className="rounded-xl bg-[var(--bg-elevated)] p-4 border border-[var(--border-subtle)] space-y-2">
                    <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                      <span>MP Ratio</span>
                      <ShieldCheck className="w-4 h-4 text-[var(--accent-emerald)]" />
                    </div>
                    <div className="font-mono-num text-3xl font-semibold text-[var(--text-primary)]">
                      {cpuzScore.multi_ratio.toFixed(2)}x
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {cpuzScore.verified ? 'Verified deterministic' : 'Check failed'}
                    </div>
                  </div>
                </div>
              )}
            </TabsContent>
          </CardContent>
        </Tabs>
      </Card>
    </div>
  );
}
