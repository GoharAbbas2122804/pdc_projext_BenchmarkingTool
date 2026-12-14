import { useState } from 'react';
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
import { Layers, Play } from 'lucide-react';
import { formatMs } from '../utils/export';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Select } from './ui/select';
import { Badge } from './ui/badge';
import { PageHeader } from './PageHeader';

export default function ExtraPdcTab({ sysInfo, isBusy, setBusy }) {
  const maxT = sysInfo?.logical_threads || 8;
  const [sortSize, setSortSize] = useState(2_000_000);
  const [sortThreads, setSortThreads] = useState(maxT);
  const [sortRes, setSortRes] = useState(null);

  const [numTasks, setNumTasks] = useState(4096);
  const [schedThreads, setSchedThreads] = useState(maxT);
  const [schedRes, setSchedRes] = useState(null);

  const [mrSizeMb, setMrSizeMb] = useState(12);
  const [mrWorkers, setMrWorkers] = useState(4);
  const [mrRes, setMrRes] = useState(null);

  const [err, setErr] = useState(null);

  const runSort = async () => {
    if (!window.pdcApi || isBusy) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await window.pdcApi.runOnce(['sort', '--size', String(sortSize), '--threads', String(sortThreads)]);
      setSortRes(res);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const runSchedule = async () => {
    if (!window.pdcApi || isBusy) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await window.pdcApi.runOnce(['schedule', '--tasks', String(numTasks), '--threads', String(schedThreads)]);
      setSchedRes(res);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const runMapReduce = async () => {
    if (!window.pdcApi || isBusy) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await window.pdcApi.runOnce(['mapreduce', '--size-mb', String(mrSizeMb), '--workers', String(mrWorkers)]);
      setMrRes(res);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const threadLoadData = schedRes
    ? schedRes.static_per_thread_ms.map((st, idx) => ({
        thread: `Core ${idx + 1}`,
        Fixed: Number(st.toFixed(2)),
        Smart: Number((schedRes.dynamic_per_thread_ms[idx] ?? 0).toFixed(2)),
      }))
    : [];

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Layers}
        title="CPU Parallel Labs"
        description="Course-aligned experiments: parallel sort, static vs dynamic scheduling, and multi-worker map-reduce word count."
      />

      {err && (
        <Card className="px-4 py-3 text-xs border-[var(--accent-bad)] text-[var(--accent-bad)]">
          {err}
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Fast Sorting */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Fast number sorting</CardTitle>
              <div className="text-[11px] text-[var(--text-secondary)]">Sorts millions of items across cores</div>
            </div>
            <Button variant="primary" size="sm" onClick={runSort} disabled={isBusy}>
              <Play className="w-3 h-3" />
              Run
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="text-[11px] text-[var(--text-secondary)] mb-1">Items</div>
                <Select
                  ariaLabel="Items to sort"
                  value={String(sortSize)}
                  onValueChange={(v) => setSortSize(Number(v))}
                  options={[
                    { value: '500000', label: '500K items' },
                    { value: '1000000', label: '1M items' },
                    { value: '2000000', label: '2M items' },
                    { value: '5000000', label: '5M items' },
                  ]}
                  className="w-full font-mono-num"
                />
              </div>
              <div>
                <div className="text-[11px] text-[var(--text-secondary)] mb-1">Cores ({sortThreads})</div>
                <input
                  type="range"
                  min={1}
                  max={maxT}
                  value={sortThreads}
                  onChange={(e) => setSortThreads(Number(e.target.value))}
                  className="w-full mt-2 accent-[var(--accent-primary)]"
                />
              </div>
            </div>

            {sortRes && (
              <div className="pt-3 hairline-t grid grid-cols-2 gap-3 text-xs font-mono-num">
                <div>
                  <div className="text-[var(--text-secondary)]">1 Core</div>
                  <div className="text-base font-semibold text-[var(--text-primary)]">{formatMs(sortRes.seq_ms)}</div>
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[var(--text-secondary)]">{sortRes.threads} Cores</span>
                    <Badge tone="emerald">{sortRes.speedup.toFixed(1)}x</Badge>
                  </div>
                  <div className="text-base font-semibold text-[var(--accent-primary)]">{formatMs(sortRes.par_ms)}</div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Smart Load Balancing */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Smart load balancing</CardTitle>
              <div className="text-[11px] text-[var(--text-secondary)]">Fixed vs dynamic core sharing</div>
            </div>
            <Button variant="primary" size="sm" onClick={runSchedule} disabled={isBusy}>
              <Play className="w-3 h-3" />
              Run
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="text-[11px] text-[var(--text-secondary)] mb-1">Jobs</div>
                <Select
                  ariaLabel="Job count"
                  value={String(numTasks)}
                  onValueChange={(v) => setNumTasks(Number(v))}
                  options={[
                    { value: '1024', label: '1,024 jobs' },
                    { value: '4096', label: '4,096 jobs' },
                    { value: '8192', label: '8,192 jobs' },
                    { value: '16384', label: '16,384 jobs' },
                  ]}
                  className="w-full font-mono-num"
                />
              </div>
              <div>
                <div className="text-[11px] text-[var(--text-secondary)] mb-1">Cores ({schedThreads})</div>
                <input
                  type="range"
                  min={2}
                  max={maxT}
                  value={schedThreads}
                  onChange={(e) => setSchedThreads(Number(e.target.value))}
                  className="w-full mt-2 accent-[var(--accent-primary)]"
                />
              </div>
            </div>

            {schedRes && (
              <div className="pt-3 hairline-t grid grid-cols-2 gap-3 text-xs font-mono-num">
                <div>
                  <div className="text-[var(--text-secondary)]">Fixed split</div>
                  <div className="text-base font-semibold text-[var(--accent-amber)]">{formatMs(schedRes.static_ms)}</div>
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[var(--text-secondary)]">Smart</span>
                    <Badge tone="emerald">{schedRes.speedup.toFixed(1)}x</Badge>
                  </div>
                  <div className="text-base font-semibold text-[var(--accent-primary)]">{formatMs(schedRes.dynamic_ms)}</div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Word Counting */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Multi-worker text scan</CardTitle>
              <div className="text-[11px] text-[var(--text-secondary)]">Counts words across worker apps</div>
            </div>
            <Button variant="primary" size="sm" onClick={runMapReduce} disabled={isBusy}>
              <Play className="w-3 h-3" />
              Run
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="text-[11px] text-[var(--text-secondary)] mb-1">Text size</div>
                <Select
                  ariaLabel="Text size"
                  value={String(mrSizeMb)}
                  onValueChange={(v) => setMrSizeMb(Number(v))}
                  options={[
                    { value: '4', label: '4 MB' },
                    { value: '12', label: '12 MB' },
                    { value: '24', label: '24 MB' },
                    { value: '48', label: '48 MB' },
                  ]}
                  className="w-full font-mono-num"
                />
              </div>
              <div>
                <div className="text-[11px] text-[var(--text-secondary)] mb-1">Workers ({mrWorkers})</div>
                <input
                  type="range"
                  min={2}
                  max={maxT}
                  value={mrWorkers}
                  onChange={(e) => setMrWorkers(Number(e.target.value))}
                  className="w-full mt-2 accent-[var(--accent-primary)]"
                />
              </div>
            </div>

            {mrRes && (
              <div className="pt-3 hairline-t grid grid-cols-2 gap-3 text-xs font-mono-num">
                <div>
                  <div className="text-[var(--text-secondary)]">1 Worker</div>
                  <div className="text-base font-semibold text-[var(--text-primary)]">{formatMs(mrRes.seq_ms)}</div>
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[var(--text-secondary)]">{mrRes.workers} Workers</span>
                    <Badge tone="emerald">{mrRes.speedup.toFixed(1)}x</Badge>
                  </div>
                  <div className="text-base font-semibold text-[var(--accent-primary)]">{formatMs(mrRes.par_ms)}</div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {schedRes && (
        <Card>
          <CardHeader>
            <CardTitle>Time spent per CPU core</CardTitle>
            <span className="text-xs text-[var(--text-muted)]">Lower & even is better</span>
          </CardHeader>
          <CardContent className="h-64 pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={threadLoadData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--grid-line)" />
                <XAxis dataKey="thread" stroke="var(--text-secondary)" fontSize={11} />
                <YAxis stroke="var(--text-secondary)" fontSize={11} unit=" ms" />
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
                <Bar dataKey="Fixed" fill="var(--accent-amber)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Smart" fill="var(--accent-primary)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
