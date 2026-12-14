import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { motion, useReducedMotion } from 'motion/react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  GitCompare,
  LayoutDashboard,
  Play,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { EmptyState, PageHeader, SegmentedControl } from './PageHeader';
import MarketFeatures from './MarketFeatures';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Switch } from './ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';
import { SpeedMetricsCard } from './SpeedMetricsCard';
import { HardwareLeaderboard } from './HardwareLeaderboard';
import { useToast } from './ui/use-toast';

const TESTS = [
  { id: 'mat-mul', name: '3D & AI Math', sizes: { small: 256, medium: 512, large: 1024 } },
  { id: 'vec-add', name: 'Memory Speed', sizes: { small: 100_000, medium: 1_000_000, large: 10_000_000 } },
  { id: 'reduce', name: 'Data Summary', sizes: { small: 100_000, medium: 1_000_000, large: 10_000_000 } },
  { id: 'sobel', name: 'Image Filter', sizes: { small: 256, medium: 512, large: 1024 } },
];

function RichChartTooltip({ active, payload, label }) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 shadow-lg text-xs">
      <div className="font-semibold text-[var(--text-primary)] mb-1.5">{label}</div>
      <div className="space-y-1 font-mono-num">
        {payload.map((entry) => (
          <div key={entry.dataKey} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: entry.color }} />
              {entry.name}
            </span>
            <span className="font-semibold text-[var(--text-primary)]">{Number(entry.value).toFixed(2)} ms</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function GrayscaleCanvas({ pixels, dim, label }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !pixels) return;
    const ctx = canvas.getContext('2d');
    const imgData = ctx.createImageData(dim, dim);
    for (let i = 0; i < pixels.length; i++) {
      const v = pixels[i];
      const idx = i * 4;
      imgData.data[idx] = v;
      imgData.data[idx + 1] = v;
      imgData.data[idx + 2] = v;
      imgData.data[idx + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
  }, [pixels, dim]);

  return (
    <div className="flex flex-col items-center gap-1.5">
      <canvas
        ref={ref}
        width={dim}
        height={dim}
        className="w-28 h-28 rounded-lg border border-[var(--border-hairline)]"
        style={{ imageRendering: 'pixelated' }}
      />
      <span className="text-xs text-[var(--text-secondary)]">{label}</span>
    </div>
  );
}

export default function BenchTab({
  sysInfo,
  selectedAdapter,
  isBusy,
  setBusy,
  onRecordRun,
  runs = [],
  onNavigate,
}) {
  const [task, setTask] = useState('mat-mul');
  const [tier, setTier] = useState('medium');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [customSize, setCustomSize] = useState('');
  const [threads, setThreads] = useState(sysInfo?.logical_threads || 8);
  const threadsCustomRef = useRef(false);
  const [iterations, setIterations] = useState(3);
  const [verify, setVerify] = useState(true);
  const [result, setResult] = useState(null);
  const [dualGpuResults, setDualGpuResults] = useState(null);
  const [err, setErr] = useState(null);
  const reduced = useReducedMotion();
  const { toast } = useToast();

  useEffect(() => {
    if (!threadsCustomRef.current && sysInfo?.logical_threads) {
      setThreads(sysInfo.logical_threads);
    }
  }, [sysInfo?.logical_threads]);

  const currentTest = TESTS.find((t) => t.id === task) || TESTS[0];
  const effectiveSize = customSize.trim()
    ? Math.max(16, Number(customSize) || currentTest.sizes[tier])
    : currentTest.sizes[tier];

  const runBench = async () => {
    if (!window.pdcApi || isBusy) return;
    setBusy(true);
    setErr(null);
    setDualGpuResults(null);
    try {
      const args = [
        'bench',
        '--task',
        task,
        '--size',
        String(effectiveSize),
        '--threads',
        String(threads),
        '--warmup',
        '1',
        '--iterations',
        String(iterations),
        '--verify',
        String(verify),
      ];
      if (selectedAdapter !== null && selectedAdapter !== undefined) {
        args.push('--adapter', String(selectedAdapter));
      }
      const res = await window.pdcApi.runOnce(args);
      setResult(res);
      onRecordRun({ ...res, timestamp: new Date().toISOString() });
      toast('Benchmark complete', {
        description: `GPU ${res.gpu_speedup_kernel.toFixed(1)}x faster than 1 CPU core`,
        duration: 3000,
      });
    } catch (e) {
      setErr(e.message);
      toast('Benchmark failed', { description: e.message, duration: 4000 });
    } finally {
      setBusy(false);
    }
  };

  const runDualGpuCompare = async () => {
    if (!window.pdcApi || isBusy || !sysInfo) return;
    const gpuAdapters = sysInfo.adapters.filter(
      (a) => a.device_type === 'DiscreteGpu' || a.device_type === 'IntegratedGpu'
    );
    const uniqueVulkan = [];
    const seenNames = new Set();
    for (const a of gpuAdapters) {
      if (a.backend === 'Vulkan' && !seenNames.has(a.name)) {
        seenNames.add(a.name);
        uniqueVulkan.push(a.index);
      }
    }
    if (uniqueVulkan.length < 2) {
      setErr('Requires at least 2 Vulkan GPUs.');
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const res = await window.pdcApi.runOnce([
        'compare-gpus',
        '--task',
        task,
        '--size',
        String(effectiveSize),
        '--threads',
        String(threads),
        '--warmup',
        '1',
        '--iterations',
        String(iterations),
        '--adapters',
        uniqueVulkan.slice(0, 2).join(','),
      ]);
      setDualGpuResults(res);
      if (res[0]) setResult(res[res.length - 1]);
      res.forEach((r) => onRecordRun({ ...r, timestamp: new Date().toISOString() }));
      toast('Dual GPU comparison complete', {
        description: `Compared ${res.length} adapters`,
        duration: 3000,
      });
    } catch (e) {
      setErr(e.message);
      toast('GPU comparison failed', { description: e.message, duration: 4000 });
    } finally {
      setBusy(false);
    }
  };

  const trendData =
    runs.length > 0
      ? runs
          .slice(0, 10)
          .reverse()
          .map((r, i) => ({
            name: `#${i + 1}`,
            gpu: Number((r.gpu_kernel_ms ?? 0).toFixed(2)),
            cpu: Number((r.cpu_par_ms ?? 0).toFixed(2)),
          }))
      : [];

  const breakdownData = result
    ? [
        {
          name: 'GPU',
          Upload: Number(result.gpu_upload_ms.toFixed(2)),
          Compute: Number(result.gpu_kernel_ms.toFixed(2)),
          Readback: Number(result.gpu_readback_ms.toFixed(2)),
        },
        {
          name: `CPU (${result.threads}T)`,
          Compute: Number(result.cpu_par_ms.toFixed(2)),
        },
        {
          name: 'CPU (1T)',
          Compute: Number(result.cpu_seq_ms.toFixed(2)),
        },
      ]
    : [];

  const animProps = (delay = 0) =>
    reduced
      ? {}
      : {
          initial: { opacity: 0, y: 8 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.28, delay, ease: [0.22, 1, 0.36, 1] },
        };

  useEffect(() => {
    if (reduced || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const charts = document.querySelectorAll('.recharts-wrapper .recharts-polar-area, .recharts-wrapper .recharts-bar');
    if (charts.length === 0) return;
    const ctx = gsap.context(() => {
      gsap.from('.recharts-wrapper', {
        opacity: 0,
        y: 12,
        duration: 0.45,
        stagger: 0.08,
        ease: 'power3.out',
      });
    });
    return () => ctx.revert();
  }, [runs, reduced]);

  return (
    <div className="space-y-5">
      <PageHeader
        icon={LayoutDashboard}
        title="Benchmark Dashboard"
        description="Measure CPU vs GPU latency on classic PDC workloads — matrix math, memory, reductions, and image filters."
        actions={
          <>
            <SegmentedControl
              value={customSize ? '' : tier}
              onChange={(t) => {
                setTier(t);
                setCustomSize('');
              }}
              options={['small', 'medium', 'large']}
              disabled={isBusy}
              size="sm"
            />
            <Button variant="secondary" size="md" onClick={() => setShowAdvanced((v) => !v)}>
              <SlidersHorizontal className="w-4 h-4" />
              Options
            </Button>
            <Button variant="primary" size="lg" onClick={runBench} disabled={isBusy}>
              <Play className="w-4 h-4" />
              {isBusy ? 'Running...' : 'Run Test'}
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        {TESTS.map((item) => {
          const active = task === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                setTask(item.id);
                setCustomSize('');
              }}
              disabled={isBusy}
              className={`px-4 py-2 rounded-full text-sm font-medium border cursor-pointer transition-colors ${
                active
                  ? 'bg-[var(--bg-surface)] border-[var(--text-primary)] text-[var(--text-primary)] shadow-sm'
                  : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.name}
            </button>
          );
        })}
      </div>

      {showAdvanced && (
        <motion.div {...animProps(0)}>
          <Card className="p-3.5 flex flex-wrap items-center gap-4 text-xs">
            <div className="flex items-center gap-1.5">
              <label htmlFor="bench-size" className="text-[var(--text-secondary)]">
                Size
              </label>
              <input
                id="bench-size"
                type="number"
                placeholder={String(currentTest.sizes[tier])}
                value={customSize}
                onChange={(e) => setCustomSize(e.target.value)}
                className="input-field w-24 h-7 rounded-md px-2 font-mono-num"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <label htmlFor="bench-threads" className="text-[var(--text-secondary)]">
                CPU Cores
              </label>
              <input
                id="bench-threads"
                type="number"
                min={1}
                max={sysInfo?.logical_threads || 64}
                value={threads}
                onChange={(e) => {
                  threadsCustomRef.current = true;
                  setThreads(Number(e.target.value));
                }}
                className="input-field w-16 h-7 rounded-md px-2 font-mono-num"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <label htmlFor="bench-iterations" className="text-[var(--text-secondary)]">
                Repeats
              </label>
              <input
                id="bench-iterations"
                type="number"
                min={1}
                max={20}
                value={iterations}
                onChange={(e) => setIterations(Number(e.target.value))}
                className="input-field w-14 h-7 rounded-md px-2 font-mono-num"
              />
            </div>
            <label className="flex items-center gap-2 text-[var(--text-secondary)] cursor-pointer">
              <Switch checked={verify} onCheckedChange={setVerify} aria-label="Verify accuracy" />
              <span>Verify accuracy</span>
            </label>
            <Button variant="secondary" size="sm" onClick={runDualGpuCompare} disabled={isBusy} className="ml-auto">
              <GitCompare className="w-3.5 h-3.5" />
              Compare GPUs
            </Button>
          </Card>
        </motion.div>
      )}

      {err && (
        <Card className="px-4 py-2.5 text-xs border-[var(--accent-bad)] text-[var(--accent-bad)]">
          {err}
        </Card>
      )}

      {/* 4-Column Speed Metrics Card */}
      <motion.div {...animProps(0.03)}>
        <SpeedMetricsCard result={result} threads={threads} />
      </motion.div>

      {/* Warm Inline Action Banner */}
      <motion.div
        {...animProps(0.06)}
        className="rounded-xl px-4 py-2.5 border border-[var(--border-accent)] flex flex-wrap items-center justify-between gap-3 text-xs"
        style={{ backgroundColor: 'var(--bg-banner)' }}
      >
        <div className="flex items-center gap-2 text-[var(--text-primary)]">
          <Sparkles className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
          <span>
            {result ? (
              <>
                Your GPU finished in{' '}
                <strong className="font-mono-num text-[var(--accent-primary)]">
                  {result.gpu_kernel_ms.toFixed(2)} ms
                </strong>{' '}
                ({result.gpu_speedup_kernel.toFixed(1)}x faster than 1 CPU core).
              </>
            ) : (
              <>
                Select a workload above and click{' '}
                <strong className="text-[var(--accent-primary)]">Run Test</strong> to measure CPU vs GPU speed.
              </>
            )}
          </span>
        </div>
        <button
          onClick={() => onNavigate?.('sweep')}
          className="inline-flex items-center gap-1 font-medium text-[var(--accent-primary)] hover:underline cursor-pointer"
        >
          View Scaling
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </motion.div>

      {/* Bottom 2-Column Split: Advanced Tabs Chart + Hardware Leaderboard */}
      <motion.div {...animProps(0.09)} className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7">
          <Card className="h-full flex flex-col justify-between">
            <Tabs defaultValue="trend" className="h-full flex flex-col">
              <CardHeader className="pb-2 flex-col items-stretch sm:flex-row sm:items-center gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-8 w-8 rounded-lg bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                    <TrendingUp className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <CardTitle>Performance Analysis</CardTitle>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {runs.length > 0 ? 'Measured execution times (ms)' : 'Waiting for first benchmark run'}
                    </div>
                  </div>
                </div>
                <TabsList>
                  <TabsTrigger value="trend">Trend</TabsTrigger>
                  <TabsTrigger value="breakdown">Breakdown</TabsTrigger>
                </TabsList>
              </CardHeader>

              <CardContent className="h-72 pt-2 flex-1">
                <TabsContent value="trend" className="h-full">
                  {trendData.length === 0 ? (
                    <EmptyState
                      className="h-full"
                      title="No trend data yet"
                      description="Run a benchmark above or use Demo in the top bar to plot measured CPU vs GPU timings."
                    />
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={trendData}>
                        <defs>
                          <linearGradient id="orangeFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#f97316" stopOpacity={0.28} />
                            <stop offset="95%" stopColor="#f97316" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--grid-line)" />
                        <XAxis dataKey="name" stroke="var(--text-secondary)" fontSize={11} />
                        <YAxis stroke="var(--text-secondary)" fontSize={11} unit=" ms" />
                        <Tooltip content={<RichChartTooltip />} />
                        <Area
                          type="monotone"
                          dataKey="cpu"
                          name="CPU Parallel"
                          stroke="var(--text-muted)"
                          strokeDasharray="4 4"
                          fill="transparent"
                          strokeWidth={1.5}
                        />
                        <Area
                          type="monotone"
                          dataKey="gpu"
                          name="GPU Kernel"
                          stroke="#f97316"
                          fill="url(#orangeFill)"
                          strokeWidth={2}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  )}
                </TabsContent>

                <TabsContent value="breakdown" className="h-full">
                  {breakdownData.length === 0 ? (
                    <EmptyState
                      className="h-full"
                      title="No breakdown yet"
                      description="Run a benchmark on this tab to inspect GPU upload, compute, and readback stages."
                    />
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={breakdownData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--grid-line)" />
                        <XAxis dataKey="name" stroke="var(--text-secondary)" fontSize={11} />
                        <YAxis stroke="var(--text-secondary)" fontSize={11} unit=" ms" />
                        <Tooltip content={<RichChartTooltip />} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="Upload" stackId="a" fill="#2563eb" radius={[0, 0, 0, 0]} />
                        <Bar dataKey="Compute" stackId="a" fill="#f97316" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="Readback" stackId="a" fill="#16a34a" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </TabsContent>
              </CardContent>
            </Tabs>
          </Card>
        </div>

        <div className="lg:col-span-5">
          <HardwareLeaderboard sysInfo={sysInfo} result={result} />
        </div>
      </motion.div>

      {/* Contextual Output for Sobel or Dual GPU */}
      {(result?.preview || dualGpuResults) && (
        <Card>
          <CardHeader>
            <CardTitle>{result?.preview ? 'Image Filter Preview' : 'Dual GPU Comparison'}</CardTitle>
          </CardHeader>
          <CardContent>
            {result?.preview ? (
              <div className="flex items-center justify-center gap-6 sm:gap-10 py-2 flex-wrap">
                <GrayscaleCanvas pixels={result.preview.input} dim={result.preview.dim} label="Original" />
                <GrayscaleCanvas pixels={result.preview.output} dim={result.preview.dim} label="Edges Detected" />
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {dualGpuResults.map((r, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg bg-[var(--bg-elevated)] p-3 flex items-center justify-between text-xs"
                  >
                    <span className="font-medium text-[var(--text-primary)] truncate">{r.adapter_name}</span>
                    <span className="font-mono-num text-[var(--accent-primary)]">
                      {r.gpu_kernel_ms.toFixed(2)} ms
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <MarketFeatures />
    </div>
  );
}
