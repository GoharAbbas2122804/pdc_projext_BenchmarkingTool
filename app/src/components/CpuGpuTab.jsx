import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { PageHeader, SegmentedControl } from './PageHeader';
import gsap from 'gsap';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckCircle2, Cpu, GitCompare, Play, Square, Trophy, Zap } from 'lucide-react';
import { formatMs } from '../utils/export';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { Progress } from './ui/progress';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import { useToast } from './ui/use-toast';

const WORKLOADS = [
  {
    id: 'mat-mul',
    name: '3D & AI Math',
    tag: 'Compute-heavy',
    presets: { light: 256, balanced: 512, heavy: 1024 },
  },
  {
    id: 'vec-add',
    name: 'Memory Speed',
    tag: 'Transfer-bound',
    presets: { light: 100_000, balanced: 2_000_000, heavy: 10_000_000 },
  },
  {
    id: 'reduce',
    name: 'Data Summary',
    tag: 'Reduction',
    presets: { light: 100_000, balanced: 2_000_000, heavy: 10_000_000 },
  },
  {
    id: 'sobel',
    name: 'Image Filter',
    tag: '2D Stencil',
    presets: { light: 256, balanced: 512, heavy: 1024 },
  },
];

function BattleTooltip({ active, payload, label }) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 shadow-lg text-xs">
      <div className="font-semibold text-[var(--text-primary)] mb-1.5">{label}</div>
      <div className="space-y-1 font-mono-num">
        {payload.map((entry) => (
          <div key={entry.dataKey} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: entry.color }} />
              {entry.name}
            </span>
            <span className="font-semibold text-[var(--text-primary)]">{formatMs(entry.value)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function CpuGpuTab({ sysInfo, selectedAdapter, isBusy, setBusy, onRecordRun }) {
  const [intensity, setIntensity] = useState('balanced');
  const [compareMode, setCompareMode] = useState('total'); // 'total' | 'kernel'
  const [results, setResults] = useState({});
  const [activeTaskId, setActiveTaskId] = useState(null);
  const [completedCount, setCompletedCount] = useState(0);
  const [err, setErr] = useState(null);
  const cancelRef = useRef(false);
  const barsRef = useRef(null);
  const reduced = useReducedMotion();
  const { toast } = useToast();

  const threads = sysInfo?.logical_threads || 8;

  useEffect(() => {
    const el = barsRef.current;
    if (!el || Object.keys(results).length === 0) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = gsap.context(() => {
      gsap.from('.battle-fill', {
        scaleX: 0,
        transformOrigin: 'left center',
        duration: 0.55,
        stagger: 0.08,
        ease: 'power2.out',
      });
      gsap.from('.battle-title', {
        opacity: 0,
        y: 10,
        duration: 0.4,
        delay: 0.15,
      });
      gsap.from('.battery-label', {
        opacity: 0,
        x: -10,
        duration: 0.3,
        stagger: 0.05,
      });
    }, el);
    return () => ctx.revert();
  }, [results, compareMode]);

  const runSingleWorkload = async (workload) => {
    const size = workload.presets[intensity];
    const args = [
      'bench',
      '--task',
      workload.id,
      '--size',
      String(size),
      '--threads',
      String(threads),
      '--warmup',
      '1',
      '--iterations',
      '2',
      '--verify',
      'true',
    ];
    if (selectedAdapter !== null && selectedAdapter !== undefined) {
      args.push('--adapter', String(selectedAdapter));
    }
    const res = await window.pdcApi.runOnce(args);
    onRecordRun?.({ ...res, timestamp: new Date().toISOString() });
    return res;
  };

  const runAllLive = async () => {
    if (!window.pdcApi || isBusy) return;
    setBusy(true);
    setErr(null);
    setResults({});
    setCompletedCount(0);
    cancelRef.current = false;

    try {
      for (let i = 0; i < WORKLOADS.length; i++) {
        if (cancelRef.current) break;
        const w = WORKLOADS[i];
        setActiveTaskId(w.id);
        const res = await runSingleWorkload(w);
        setResults((prev) => ({ ...prev, [w.id]: res }));
        setCompletedCount(i + 1);
      }
      if (!cancelRef.current) {
        toast('Live suite complete', {
          description: `All ${WORKLOADS.length} workloads tested`,
          duration: 3000,
        });
      }
    } catch (e) {
      setErr(e.message);
    } finally {
      setActiveTaskId(null);
      setBusy(false);
    }
  };

  const runOneLive = async (workload) => {
    if (!window.pdcApi || isBusy) return;
    setBusy(true);
    setErr(null);
    setActiveTaskId(workload.id);
    try {
      const res = await runSingleWorkload(workload);
      setResults((prev) => ({ ...prev, [workload.id]: res }));
    } catch (e) {
      setErr(e.message);
    } finally {
      setActiveTaskId(null);
      setBusy(false);
    }
  };

  const stopLive = () => {
    cancelRef.current = true;
  };

  const evaluated = WORKLOADS.map((w) => {
    const r = results[w.id];
    if (!r) return { workload: w, data: null };
    const gpuTime = compareMode === 'total' ? r.gpu_total_ms : r.gpu_kernel_ms;
    const cpuTime = r.cpu_par_ms;
    const gpuWins = gpuTime < cpuTime;
    const margin = gpuWins ? cpuTime / Math.max(gpuTime, 1e-6) : gpuTime / Math.max(cpuTime, 1e-6);
    return {
      workload: w,
      data: r,
      gpuTime,
      cpuTime,
      gpuWins,
      margin,
    };
  });

  const finishedList = evaluated.filter((e) => e.data !== null);
  const gpuWinners = finishedList.filter((e) => e.gpuWins);
  const cpuWinners = finishedList.filter((e) => !e.gpuWins);

  const chartData = evaluated.map((e) => ({
    name: e.workload.name,
    'CPU 1-Core': e.data ? Number(e.data.cpu_seq_ms.toFixed(2)) : 0,
    [`CPU ${threads}T`]: e.data ? Number(e.data.cpu_par_ms.toFixed(2)) : 0,
    [compareMode === 'total' ? 'GPU End-to-End' : 'GPU Kernel']: e.data ? Number(e.gpuTime.toFixed(2)) : 0,
  }));

  return (
    <div className="space-y-5">
      <PageHeader
        icon={GitCompare}
        title="CPU vs GPU Arena"
        description="Run workloads live and see which tasks win on your CPU versus graphics card — including PCIe end-to-end cost."
        actions={
          <>
            <SegmentedControl
              value={intensity}
              onChange={setIntensity}
              options={['light', 'balanced', 'heavy']}
              disabled={isBusy}
            />
            {isBusy && activeTaskId && (
              <Button variant="danger" size="lg" onClick={stopLive}>
                <Square className="w-4 h-4" />
                Stop
              </Button>
            )}
            <Button variant="primary" size="lg" onClick={runAllLive} disabled={isBusy}>
              <Play className="w-4 h-4" />
              {isBusy ? `Testing…` : 'Run All Live'}
            </Button>
          </>
        }
      />

      {(isBusy || err) && (
        <Card className="p-4 space-y-2">
          {isBusy && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-mono-num text-[var(--accent-primary)] gap-3">
                <span className="truncate">
                  Running: {WORKLOADS.find((w) => w.id === activeTaskId)?.name || 'Preparing'}
                </span>
                <span className="shrink-0">
                  {completedCount} / {WORKLOADS.length}
                </span>
              </div>
              <Progress value={(completedCount / WORKLOADS.length) * 100} color="var(--accent-primary)" />
            </div>
          )}
          {err && <div className="text-sm text-[var(--accent-bad)]">{err}</div>}
        </Card>
      )}

      {/* Who Wins Summary Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="p-5 space-y-3 border-[var(--border-accent)]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] flex items-center justify-center">
                <Zap className="w-5 h-5" />
              </div>
              <div>
                <div className="text-base font-semibold text-[var(--text-primary)]">Better on GPU</div>
                <div className="text-xs text-[var(--text-secondary)]">High parallelism &amp; math-heavy tasks</div>
              </div>
            </div>
            <Badge tone="emerald">{gpuWinners.length} Tasks</Badge>
          </div>

          <div className="space-y-2 pt-1">
            {gpuWinners.length === 0 ? (
              <div className="text-sm text-[var(--text-muted)]">
                {finishedList.length === 0 ? 'Run live test to see GPU winners.' : 'No tasks beat CPU at this size.'}
              </div>
            ) : (
              gpuWinners.map((item) => (
                <div
                  key={item.workload.id}
                  className="flex items-center justify-between rounded-xl bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm"
                >
                  <span className="font-medium text-[var(--text-primary)]">{item.workload.name}</span>
                  <span className="font-mono-num font-semibold text-[var(--accent-emerald)]">
                    {item.margin.toFixed(1)}x faster ({formatMs(item.gpuTime)})
                  </span>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center">
                <Cpu className="w-5 h-5" />
              </div>
              <div>
                <div className="text-base font-semibold text-[var(--text-primary)]">Better on CPU</div>
                <div className="text-xs text-[var(--text-secondary)]">Low-latency &amp; memory-transfer bound tasks</div>
              </div>
            </div>
            <Badge tone="orange">{cpuWinners.length} Tasks</Badge>
          </div>

          <div className="space-y-2 pt-1">
            {cpuWinners.length === 0 ? (
              <div className="text-sm text-[var(--text-muted)]">
                {finishedList.length === 0 ? 'Run live test to see CPU winners.' : 'GPU won every workload.'}
              </div>
            ) : (
              cpuWinners.map((item) => (
                <div
                  key={item.workload.id}
                  className="flex items-center justify-between rounded-xl bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm"
                >
                  <span className="font-medium text-[var(--text-primary)]">{item.workload.name}</span>
                  <span className="font-mono-num font-semibold text-[var(--accent-primary)]">
                    {item.margin.toFixed(1)}x faster ({formatMs(item.cpuTime)})
                  </span>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* Grouped Bar Chart + Per-Task Live Head-to-Head */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6">
          <Card className="h-full flex flex-col justify-between">
            <CardHeader className="flex-wrap gap-2">
              <div>
                <CardTitle>Execution Latency Comparison</CardTitle>
                <div className="text-xs text-[var(--text-secondary)]">Lower bar means faster completion (ms)</div>
              </div>
              <Tabs value={compareMode} onValueChange={setCompareMode}>
                <TabsList>
                  <TabsTrigger value="total">Real-World (PCIe)</TabsTrigger>
                  <TabsTrigger value="kernel">Kernel Only</TabsTrigger>
                </TabsList>
              </Tabs>
            </CardHeader>
            <CardContent className="h-80 pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--grid-line)" />
                  <XAxis dataKey="name" stroke="var(--text-secondary)" fontSize={12} />
                  <YAxis stroke="var(--text-secondary)" fontSize={12} unit=" ms" />
                  <Tooltip content={<BattleTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="CPU 1-Core" fill="#9ca3af" radius={[4, 4, 0, 0]} />
                  <Bar dataKey={`CPU ${threads}T`} fill="#2563eb" radius={[4, 4, 0, 0]} />
                  <Bar
                    dataKey={compareMode === 'total' ? 'GPU End-to-End' : 'GPU Kernel'}
                    fill="#f97316"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-6" ref={barsRef}>
          <Card className="h-full">
            <CardHeader>
              <div>
                <CardTitle>Task-by-Task Head-to-Head</CardTitle>
                <div className="text-xs text-[var(--text-secondary)]">Click any task to test individually</div>
              </div>
              <Trophy className="w-5 h-5 text-[var(--accent-primary)]" />
            </CardHeader>
            <CardContent className="space-y-3">
              <AnimatePresence>
                {evaluated.map(({ workload, data, gpuTime, cpuTime, gpuWins, margin }) => {
                  const isRunningThis = activeTaskId === workload.id;
                  const maxMs = data ? Math.max(gpuTime, cpuTime, 0.01) : 1;
                  return (
                    <motion.div
                      key={workload.id}
                      initial={reduced ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-[var(--text-primary)]">{workload.name}</span>
                          <Badge tone="neutral">{workload.tag}</Badge>
                        </div>
                        <div className="flex items-center gap-2">
                          {data && (
                            <Badge tone={gpuWins ? 'emerald' : 'orange'}>
                              <CheckCircle2 className="w-3 h-3" />
                              {gpuWins ? `GPU ${margin.toFixed(1)}x` : `CPU ${margin.toFixed(1)}x`}
                            </Badge>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => runOneLive(workload)}
                            disabled={isBusy}
                          >
                            <Play className="w-3.5 h-3.5" />
                            {isRunningThis ? 'Running' : 'Test'}
                          </Button>
                        </div>
                      </div>

                      {data ? (
                        <div className="space-y-1.5 text-xs font-mono-num">
                          <div className="flex items-center gap-2">
                            <span className="w-16 text-[var(--text-secondary)]">CPU {threads}T</span>
                            <div className="flex-1 h-2.5 rounded-full bg-[var(--bg-surface)] overflow-hidden">
                              <div
                                className="battle-fill h-full rounded-full bg-[var(--accent-cobalt)]"
                                style={{ width: `${Math.max(4, (cpuTime / maxMs) * 100)}%` }}
                              />
                            </div>
                            <span className="w-20 text-right font-semibold text-[var(--text-primary)]">
                              {formatMs(cpuTime)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="w-16 text-[var(--text-secondary)]">GPU</span>
                            <div className="flex-1 h-2.5 rounded-full bg-[var(--bg-surface)] overflow-hidden">
                              <div
                                className="battle-fill h-full rounded-full"
                                style={{
                                  width: `${Math.max(4, (gpuTime / maxMs) * 100)}%`,
                                  backgroundColor: gpuWins ? 'var(--accent-emerald)' : 'var(--accent-primary)',
                                }}
                              />
                            </div>
                            <span className="w-20 text-right font-semibold text-[var(--text-primary)]">
                              {formatMs(gpuTime)}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="text-xs text-[var(--text-muted)]">
                          Size {workload.presets[intensity].toLocaleString()}
                        </div>
                      )}
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
