import { useEffect, useRef, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, GitBranch, Play, Square } from 'lucide-react';
import { exportSvgContainerAsPng } from '../utils/export';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Select } from './ui/select';
import { Switch } from './ui/switch';
import { Badge } from './ui/badge';
import { useToast } from './ui/use-toast';
import { PageHeader } from './PageHeader';

const THREAD_SIZES = {
  'mat-mul': 512,
  'vec-add': 5_000_000,
  reduce: 5_000_000,
  sobel: 1024,
};

const WORKLOAD_OPTIONS = [
  { value: 'mat-mul', label: '3D & AI Math' },
  { value: 'vec-add', label: 'Memory Speed' },
  { value: 'reduce', label: 'Data Summary' },
  { value: 'sobel', label: 'Image Filter' },
];

export default function SweepTab({ sysInfo, selectedAdapter, isBusy, setBusy, onRecordRuns }) {
  const [task, setTask] = useState('mat-mul');
  const threads = sysInfo?.logical_threads || 8;
  const [logScale, setLogScale] = useState(false);

  const [progress, setProgress] = useState(null);
  const [sweepPoints, setSweepPoints] = useState([]);
  const [crossoverSize, setCrossoverSize] = useState(null);
  const [threadPoints, setThreadPoints] = useState([]);
  const [err, setErr] = useState(null);
  const { toast } = useToast();

  const crossoverChartRef = useRef(null);
  const threadChartRef = useRef(null);

  useEffect(() => {
    if (!window.pdcApi?.onEvent) return;
    const unsub = window.pdcApi.onEvent((ev) => {
      if (ev.type === 'progress') {
        setProgress({ current: ev.current, total: ev.total, message: ev.message });
        if (ev.point) {
          setSweepPoints((prev) => [...prev, ev.point]);
        }
      }
    });
    return unsub;
  }, []);

  const runSizeSweep = async () => {
    if (!window.pdcApi || isBusy) return;
    setBusy(true);
    setErr(null);
    setSweepPoints([]);
    setCrossoverSize(null);
    setProgress({ current: 0, total: 1, message: 'Testing workload sizes...' });

    try {
      const args = ['sweep', '--task', task, '--threads', String(threads), '--warmup', '1', '--iterations', '2'];
      if (selectedAdapter !== null && selectedAdapter !== undefined) {
        args.push('--adapter', String(selectedAdapter));
      }
      const res = await window.pdcApi.startStream(args);
      if (!res.cancelled && res.result) {
        setSweepPoints(res.result.points);
        setCrossoverSize(res.result.crossover_size);
        onRecordRuns(res.result.points.map((p) => ({ ...p, timestamp: new Date().toISOString() })));
        toast('Size sweep complete', {
          description: `GPU tipping point at ${res.result.crossover_size?.toLocaleString() ?? 'not reached'}`,
          duration: 3000,
        });
      }
    } catch (e) {
      setErr(e.message);
      toast('Size sweep failed', { description: e.message, duration: 4000 });
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const runThreadSweep = async () => {
    if (!window.pdcApi || isBusy) return;
    setBusy(true);
    setErr(null);
    setThreadPoints([]);
    setProgress({ current: 0, total: threads, message: 'Testing CPU core scaling...' });

    try {
      const args = [
        'thread-sweep',
        '--task',
        task,
        '--size',
        String(THREAD_SIZES[task]),
        '--max-threads',
        String(threads),
        '--warmup',
        '1',
        '--iterations',
        '2',
      ];
      const res = await window.pdcApi.startStream(args);
      if (!res.cancelled && res.result) {
        setThreadPoints(
          res.result.points.map((p) => ({
            ...p,
            ideal_speedup: p.threads,
          }))
        );
        const best = res.result.points.reduce((m, p) => (p.speedup > m ? p.speedup : m), 0);
        toast('Thread sweep complete', {
          description: `Up to ${best.toFixed(1)}x speedup`,
          duration: 3000,
        });
      }
    } catch (e) {
      setErr(e.message);
      toast('Thread sweep failed', { description: e.message, duration: 4000 });
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const cancelRun = async () => {
    if (window.pdcApi) {
      await window.pdcApi.cancelStream();
    }
  };

  const peakSpeedup = threadPoints.length > 0 ? Math.max(...threadPoints.map((p) => p.speedup)) : null;

  return (
    <div className="space-y-5">
      <PageHeader
        icon={GitBranch}
        title="Scaling Curves"
        description="Find the GPU tipping point and measure how speedup scales with CPU threads — classic PDC Amdahl analysis."
        actions={
          <>
            <Select
              ariaLabel="Scaling test type"
              value={task}
              onValueChange={setTask}
              options={WORKLOAD_OPTIONS}
              disabled={isBusy}
              className="w-40"
            />
            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
              <Switch checked={logScale} onCheckedChange={setLogScale} aria-label="Log scale" />
              <span>Log scale</span>
            </label>
            <Button variant="primary" size="lg" onClick={runSizeSweep} disabled={isBusy}>
              <Play className="w-4 h-4" />
              GPU Tipping Point
            </Button>
            <Button variant="secondary" size="lg" onClick={runThreadSweep} disabled={isBusy}>
              <Play className="w-4 h-4" />
              Core Scaling
            </Button>
            {isBusy && (
              <Button variant="danger" size="lg" onClick={cancelRun}>
                <Square className="w-4 h-4" />
                Stop
              </Button>
            )}
          </>
        }
      />

      {progress && (
        <Card className="p-3 border-[var(--border-emerald)]">
          <div className="flex justify-between text-xs mb-1.5 font-mono-num text-[var(--accent-primary)]">
            <span>{progress.message}</span>
            <span>
              {progress.current} / {progress.total}
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
            <div
              className="h-full w-full bg-[var(--accent-primary)] origin-left transition-transform duration-150"
              style={{ transform: `scaleX(${Math.min(1, progress.current / Math.max(1, progress.total))})` }}
            />
          </div>
        </Card>
      )}

      {err && (
        <Card className="px-4 py-3 text-xs border-[var(--accent-bad)] text-[var(--accent-bad)]">
          {err}
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card ref={crossoverChartRef}>
          <CardHeader>
            <div>
              <div className="flex items-center gap-2">
                <CardTitle>When GPU beats CPU</CardTitle>
                <Badge tone={crossoverSize !== null ? 'emerald' : 'neutral'}>
                  {crossoverSize !== null
                    ? `Wins at ${crossoverSize.toLocaleString()}`
                    : sweepPoints.length > 0
                      ? 'CPU faster'
                      : 'Ready'}
                </Badge>
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                Shows the exact size where graphics card speed overtakes your CPU
              </div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => exportSvgContainerAsPng(crossoverChartRef.current, `${task}-crossover.png`)}
            >
              <Download className="w-3.5 h-3.5" />
              Save
            </Button>
          </CardHeader>
          <CardContent className="h-72 pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={sweepPoints}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--grid-line)" />
                <XAxis dataKey="size" stroke="var(--text-secondary)" fontSize={11} />
                <YAxis
                  stroke="var(--text-secondary)"
                  fontSize={11}
                  scale={logScale ? 'log' : 'auto'}
                  domain={logScale ? ['auto', 'auto'] : [0, 'auto']}
                  unit=" ms"
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                    fontSize: 12,
                    borderRadius: 8,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="cpu_seq_ms" name="1 CPU Core" stroke="var(--accent-amber)" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="cpu_par_ms" name="All CPU Cores" stroke="var(--accent-cobalt)" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="gpu_total_ms" name="GPU" stroke="var(--accent-primary)" strokeWidth={2.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card ref={threadChartRef}>
          <CardHeader>
            <div>
              <div className="flex items-center gap-2">
                <CardTitle>CPU core scaling</CardTitle>
                <Badge tone={peakSpeedup ? 'cobalt' : 'neutral'}>
                  {peakSpeedup ? `Up to ${peakSpeedup.toFixed(1)}x faster` : 'Ready'}
                </Badge>
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                How much faster tasks finish as more CPU cores work together
              </div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => exportSvgContainerAsPng(threadChartRef.current, `${task}-thread-scaling.png`)}
            >
              <Download className="w-3.5 h-3.5" />
              Save
            </Button>
          </CardHeader>
          <CardContent className="h-72 pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={threadPoints}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--grid-line)" />
                <XAxis dataKey="threads" stroke="var(--text-secondary)" fontSize={11} />
                <YAxis stroke="var(--text-secondary)" fontSize={11} unit="x" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                    fontSize: 12,
                    borderRadius: 8,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="speedup" name="Actual Speedup" stroke="var(--accent-primary)" strokeWidth={2.5} />
                <Line type="monotone" dataKey="ideal_speedup" name="Ideal" stroke="var(--text-muted)" strokeDasharray="5 5" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
