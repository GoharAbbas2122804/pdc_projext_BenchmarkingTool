import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Activity,
  Cpu,
  Download,
  Flame,
  Gauge,
  GitBranch,
  GitCompare,
  History,
  Layers,
  LayoutDashboard,
  Moon,
  Play,
  Search,
  Sun,
} from 'lucide-react';
import BenchTab from './components/BenchTab';
import CpuGpuTab from './components/CpuGpuTab';
import MonitorTab from './components/MonitorTab';
import StressTab from './components/StressTab';
import SweepTab from './components/SweepTab';
import ExtraPdcTab from './components/ExtraPdcTab';
import CpuzTab from './components/CpuzTab';
import HistoryTab from './components/HistoryTab';
import CompareResults from './components/CompareResults';
import CommandPalette from './components/CommandPalette';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Toaster } from './components/ui/toaster';
import { useToast } from './components/ui/use-toast';
import { Button } from './components/ui/button';
import { Select } from './components/ui/select';
import { Separator } from './components/ui/separator';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from './components/ui/sidebar';
import vectraIcon from './assets/icon.png';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

const NAV_GROUPS = [
  {
    title: 'Overview',
    items: [
      { id: 'bench', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'monitor', label: 'Live Monitor', icon: Activity },
    ],
  },
  {
    title: 'Benchmarks',
    items: [
      { id: 'cpugpu', label: 'CPU vs GPU', icon: GitCompare },
      { id: 'stress', label: 'Stress Lab', icon: Flame },
      { id: 'sweep', label: 'Scaling Curves', icon: GitBranch },
      { id: 'extra', label: 'CPU Tests', icon: Layers },
    ],
  },
  {
    title: 'System',
    items: [
      { id: 'cpuz', label: 'CPU-Z Inspector', icon: Cpu },
      { id: 'history', label: 'Saved Results', icon: History },
    ],
  },
];

const TAB_BREADCRUMBS = {
  bench: ['Overview', 'Dashboard'],
  monitor: ['Overview', 'Live Monitor'],
  cpugpu: ['Benchmarks', 'CPU vs GPU'],
  stress: ['Benchmarks', 'Stress Lab'],
  sweep: ['Benchmarks', 'Scaling Curves'],
  extra: ['Benchmarks', 'CPU Tests'],
  cpuz: ['System', 'CPU-Z Inspector'],
  history: ['System', 'Saved Results'],
};

const HISTORY_KEY = 'vectra_benchmark_history_v1';
const THEME_KEY = 'vectra_theme_v1';

function AppSidebar({ activeTab, onNavigate, telemetry }) {
  const { setOpenMobile } = useSidebar();

  const handleSelect = (id) => {
    onNavigate(id);
    setOpenMobile(false);
  };

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-14 justify-center hairline-b px-3 group-data-[collapsible=icon]:px-0">
        <div className="flex items-center gap-2.5 min-w-0 group-data-[collapsible=icon]:justify-center">
          <img
            src={vectraIcon}
            alt="Vectra"
            className="size-8 rounded-lg shrink-0 object-contain"
          />
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <div className="text-sm font-bold tracking-tight text-[var(--text-primary)] leading-tight truncate">
              Vectra
            </div>
            <div className="text-[11px] text-[var(--text-muted)] leading-tight truncate">
              Compute Studio
            </div>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent className="py-2">
        {NAV_GROUPS.map((group) => (
          <SidebarGroup key={group.title}>
            <SidebarGroupLabel>{group.title}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map(({ id, label, icon: Icon }) => (
                  <SidebarMenuItem key={id}>
                    <SidebarMenuButton
                      type="button"
                      isActive={activeTab === id}
                      tooltip={label}
                      onClick={() => handleSelect(id)}
                    >
                      <Icon />
                      <span>{label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="hairline-t">
        <div className="group-data-[collapsible=icon]:hidden">
          {telemetry ? (
            <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-2.5 space-y-1 text-xs font-mono-num">
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-secondary)]">CPU</span>
                <span className="font-semibold text-[var(--text-primary)]">
                  {telemetry.cpu_usage_pct.toFixed(0)}% ({telemetry.avg_freq_mhz} MHz)
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-secondary)]">RAM</span>
                <span className="text-[var(--text-primary)]">
                  {(telemetry.memory_used_mb / 1024).toFixed(1)} /{' '}
                  {(telemetry.memory_total_mb / 1024).toFixed(0)} GB
                </span>
              </div>
              {telemetry.gpu && (
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--text-secondary)]">GPU</span>
                  <span className="text-[var(--accent-primary)]">
                    {telemetry.gpu.utilization_pct.toFixed(0)}% ({telemetry.gpu.temperature_c.toFixed(0)}°C)
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-3 py-2 text-xs text-[var(--text-muted)]">
              Telemetry waiting for engine
            </div>
          )}
        </div>

        <div className="hidden group-data-[collapsible=icon]:flex justify-center">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                type="button"
                tooltip={
                  telemetry
                    ? `CPU ${telemetry.cpu_usage_pct.toFixed(0)}% · RAM ${(telemetry.memory_used_mb / 1024).toFixed(1)} GB`
                    : 'Live Monitor'
                }
                onClick={() => handleSelect('monitor')}
              >
                <Activity className="text-[var(--accent-primary)]" />
                <span>Live Monitor</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </div>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState('bench');
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) || 'light');
  const [sysInfo, setSysInfo] = useState(null);
  const [selectedAdapter, setSelectedAdapter] = useState(null);
  const [telemetry, setTelemetry] = useState(null);
  const [telemetryHistory, setTelemetryHistory] = useState([]);
  const [isBusy, setIsBusy] = useState(false);
  const [demoStatus, setDemoStatus] = useState(null);
  const [error, setError] = useState(null);
  const reducedMotion = useReducedMotion();

  const { toast } = useToast();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareRuns, setCompareRuns] = useState([]);

  const [runs, setRuns] = useState(() => {
    try {
      const saved = localStorage.getItem(HISTORY_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(runs));
    } catch {
      // ignore quota issues
    }
  }, [runs]);

  const navigate = (id) => {
    setActiveTab(id);
  };

  const pushTelemetry = useCallback((t) => {
    if (!t) return;
    setTelemetry(t);
    const now = new Date();
    const label = now.toLocaleTimeString([], { minute: '2-digit', second: '2-digit' });
    const ramPct = (t.memory_used_mb / Math.max(1, t.memory_total_mb)) * 100;
    setTelemetryHistory((prev) => [
      ...prev.slice(-59),
      {
        time: label,
        cpu: Number(t.cpu_usage_pct.toFixed(1)),
        ram: Number(ramPct.toFixed(1)),
        gpu: Number((t.gpu?.utilization_pct ?? 0).toFixed(1)),
        gpuTemp: Number((t.gpu?.temperature_c ?? 0).toFixed(1)),
      },
    ]);
  }, []);

  useEffect(() => {
    if (!window.pdcApi) {
      setError('Engine not connected');
      return;
    }
    window.pdcApi
      .getSystemInfo()
      .then((info) => {
        setSysInfo(info);
        const discrete = info.adapters.find((a) => a.device_type === 'DiscreteGpu');
        setSelectedAdapter(discrete ? discrete.index : info.adapters[0]?.index ?? null);
      })
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (!window.pdcApi?.getTelemetry || isBusy) return;
    let active = true;
    const poll = () => {
      window.pdcApi
        .getTelemetry()
        .then((t) => {
          if (active) pushTelemetry(t);
        })
        .catch(() => {});
    };
    poll();
    const id = setInterval(poll, 2000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [isBusy, pushTelemetry]);

  const recordRun = (run) => setRuns((prev) => [run, ...prev]);
  const recordRuns = (newRuns) => setRuns((prev) => [...newRuns.reverse(), ...prev]);

  const openCompare = (runsToCompare) => {
    setCompareRuns(runsToCompare);
    setCompareOpen(true);
  };

  const exportPdfReport = async () => {
    if (!window.pdcApi || runs.length === 0) {
      toast('Nothing to export', { description: 'Run a benchmark first.', duration: 3000 });
      return;
    }
    try {
      const info = await window.pdcApi.getSystemInfo();
      const doc = new jsPDF();
      const title = 'Vectra — CPU vs GPU Benchmark Report';
      doc.setFontSize(20);
      doc.setTextColor(30, 41, 59);
      doc.text(title, 20, 22);
      doc.setFontSize(11);
      doc.setTextColor(100, 116, 139);
      doc.text(`Generated ${new Date().toLocaleString()} · ${info.cpu_brand} · ${info.logical_threads} threads`, 20, 34);

      const headers = [['Test', 'Size', 'Threads', '1 Core (ms)', 'All Cores (ms)', 'GPU Kernel (ms)', 'GPU Speedup']];
      const data = runs.slice(0, 50).map((r) => [
        r.task,
        r.size ? r.size.toLocaleString() : '—',
        r.threads ? r.threads.toString() : '—',
        r.cpu_seq_ms != null ? r.cpu_seq_ms.toFixed(2) : '—',
        r.cpu_par_ms != null ? r.cpu_par_ms.toFixed(2) : '—',
        r.gpu_kernel_ms != null ? r.gpu_kernel_ms.toFixed(2) : '—',
        r.gpu_speedup_total != null ? `${r.gpu_speedup_total.toFixed(1)}x` : '—',
      ]);

      autoTable(doc, { head: headers, body: data, startY: 44, theme: 'grid', headStyles: { fillColor: [232, 109, 18] } });
      const pdfDataUri = doc.output('datauristring');
      const res = await window.pdcApi.saveFile({
        defaultName: `vectra-benchmark-${new Date().toISOString().slice(0, 10)}.pdf`,
        filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
        content: pdfDataUri,
        isBase64: true,
      });
      if (res?.saved) {
        toast('Report exported', { description: `Saved to ${res.filePath}`, duration: 3000 });
      }
    } catch (e) {
      toast('Export failed', { description: e.message, duration: 4000 });
    }
  };

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
      if (e.key === 'Escape' && paletteOpen) setPaletteOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [paletteOpen]);

  const runFullCourseDemo = async () => {
    if (!window.pdcApi || isBusy) return;
    setIsBusy(true);
    setError(null);
    const threads = String(sysInfo?.logical_threads || 8);
    const adapterArg =
      selectedAdapter !== null && selectedAdapter !== undefined ? ['--adapter', String(selectedAdapter)] : [];
    const steps = [
      { label: 'Memory Speed', args: ['bench', '--task', 'vec-add', '--size', '1000000', '--threads', threads, ...adapterArg] },
      { label: '3D & AI Math', args: ['bench', '--task', 'mat-mul', '--size', '512', '--threads', threads, ...adapterArg] },
      { label: 'Data Summary', args: ['bench', '--task', 'reduce', '--size', '1000000', '--threads', threads, ...adapterArg] },
      { label: 'Image Filter', args: ['bench', '--task', 'sobel', '--size', '512', '--threads', threads, ...adapterArg] },
    ];
    try {
      const collected = [];
      for (let i = 0; i < steps.length; i++) {
        setDemoStatus(`Running ${i + 1}/${steps.length}: ${steps[i].label}`);
        const res = await window.pdcApi.runOnce(steps[i].args);
        collected.push({ ...res, timestamp: new Date().toISOString() });
      }
      recordRuns(collected);
      setDemoStatus('Demo complete');
      toast('Demo complete', { description: `${collected.length} benchmarks finished`, duration: 3000 });
      setActiveTab('history');
    } catch (e) {
      setError(e.message);
      setDemoStatus(null);
    } finally {
      setIsBusy(false);
    }
  };

  const adapterOptions =
    sysInfo?.adapters.map((a) => ({
      value: String(a.index),
      label: a.name,
    })) || [];

  const [sectionName, pageName] = TAB_BREADCRUMBS[activeTab] || ['Overview', 'Dashboard'];

  return (
    <SidebarProvider defaultOpen>
      <Toaster theme={theme} />
      <AppSidebar activeTab={activeTab} onNavigate={navigate} telemetry={telemetry} />

      <SidebarInset>
        <header className="sticky top-0 z-20 min-h-14 px-4 sm:px-6 py-2 bg-[var(--bg-surface)]/90 backdrop-blur-md hairline-b flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm min-w-0">
            <SidebarTrigger />
            <Separator orientation="vertical" className="h-4 mx-0.5" />
            <Gauge className="w-4 h-4 text-[var(--text-secondary)] shrink-0 hidden sm:block" />
            <span className="text-[var(--text-secondary)] hidden sm:inline">{sectionName}</span>
            <span className="text-[var(--text-muted)] hidden sm:inline">/</span>
            <span className="font-semibold text-[var(--text-primary)] truncate">{pageName}</span>

            {(error || demoStatus || isBusy) && (
              <span
                className="ml-2 text-xs font-medium truncate max-w-[40vw] sm:max-w-xs"
                style={{ color: error ? 'var(--accent-bad)' : 'var(--accent-primary)' }}
              >
                {error || demoStatus || 'Running benchmark'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap justify-end">
            {adapterOptions.length > 1 && (
              <Select
                ariaLabel="Graphics Card"
                value={selectedAdapter !== null ? String(selectedAdapter) : undefined}
                onValueChange={(v) => setSelectedAdapter(Number(v))}
                options={adapterOptions}
                disabled={isBusy}
                className="max-w-[160px] sm:max-w-[200px] h-9"
              />
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open command palette"
              className="hidden md:inline-flex gap-1.5 text-[var(--text-secondary)]"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Commands</span>
              <kbd className="rounded bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-1.5 py-0.5 text-[10px] font-mono-num">
                Ctrl+K
              </kbd>
            </Button>

            <div className="inline-flex items-center rounded-full p-0.5 bg-[var(--bg-pill)] border border-[var(--border-hairline)]">
              <button
                type="button"
                onClick={() => setTheme('light')}
                aria-pressed={theme === 'light'}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                  theme === 'light'
                    ? 'bg-[var(--bg-pill-active)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Light</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                aria-pressed={theme === 'dark'}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                  theme === 'dark'
                    ? 'bg-[var(--bg-pill-active)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Dark</span>
              </button>
            </div>

            <Button variant="primary" size="sm" onClick={runFullCourseDemo} disabled={isBusy}>
              <Play className="w-3.5 h-3.5" />
              Demo
            </Button>

            {runs.length > 0 && (
              <>
                <Button variant="outline" size="sm" onClick={exportPdfReport} disabled={isBusy} className="hidden md:inline-flex">
                  <Download className="w-3.5 h-3.5" />
                  PDF
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openCompare(runs.slice(0, 2))}
                  disabled={isBusy || runs.length < 2}
                  className="hidden md:inline-flex"
                >
                  <GitCompare className="w-3.5 h-3.5" />
                  Compare
                </Button>
              </>
            )}
          </div>
        </header>

        <main className="main-scroll flex-1 p-4 sm:p-6 lg:p-8">
          <div className="max-w-[1280px] w-full mx-auto">
            <ErrorBoundary resetKey={activeTab} onReset={() => setActiveTab('bench')}>
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeTab}
                  initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? undefined : { opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                >
                  {activeTab === 'bench' && (
                    <BenchTab
                      sysInfo={sysInfo}
                      selectedAdapter={selectedAdapter}
                      isBusy={isBusy}
                      setBusy={setIsBusy}
                      onRecordRun={recordRun}
                      runs={runs}
                      onNavigate={navigate}
                    />
                  )}
                  {activeTab === 'monitor' && (
                    <MonitorTab sysInfo={sysInfo} telemetry={telemetry} history={telemetryHistory} />
                  )}
                  {activeTab === 'cpugpu' && (
                    <CpuGpuTab
                      sysInfo={sysInfo}
                      selectedAdapter={selectedAdapter}
                      isBusy={isBusy}
                      setBusy={setIsBusy}
                      onRecordRun={recordRun}
                    />
                  )}
                  {activeTab === 'stress' && (
                    <StressTab
                      sysInfo={sysInfo}
                      selectedAdapter={selectedAdapter}
                      isBusy={isBusy}
                      setBusy={setIsBusy}
                      onLiveTelemetry={pushTelemetry}
                    />
                  )}
                  {activeTab === 'sweep' && (
                    <SweepTab
                      sysInfo={sysInfo}
                      selectedAdapter={selectedAdapter}
                      isBusy={isBusy}
                      setBusy={setIsBusy}
                      onRecordRuns={recordRuns}
                    />
                  )}
                  {activeTab === 'extra' && (
                    <ExtraPdcTab sysInfo={sysInfo} isBusy={isBusy} setBusy={setIsBusy} />
                  )}
                  {activeTab === 'cpuz' && (
                    <CpuzTab sysInfo={sysInfo} telemetry={telemetry} isBusy={isBusy} setBusy={setIsBusy} />
                  )}
                  {activeTab === 'history' && (
                    <HistoryTab runs={runs} onClear={() => setRuns([])} onCompare={openCompare} />
                  )}
                </motion.div>
              </AnimatePresence>
            </ErrorBoundary>
          </div>
        </main>
      </SidebarInset>

      <CommandPalette
        open={paletteOpen}
        setOpen={setPaletteOpen}
        theme={theme}
        onNavigate={navigate}
        onDemo={runFullCourseDemo}
        onExport={exportPdfReport}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
      />

      {compareOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm p-4 flex items-center justify-center"
          onClick={() => setCompareOpen(false)}
        >
          <div
            className="w-full max-w-[1100px] max-h-[90vh] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-2xl p-4 sm:p-6 overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <CompareResults runs={compareRuns} onClose={() => setCompareOpen(false)} onNavigate={navigate} />
          </div>
        </div>
      )}
    </SidebarProvider>
  );
}
