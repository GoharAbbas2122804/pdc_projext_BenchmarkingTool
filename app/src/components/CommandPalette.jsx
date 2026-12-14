import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Cpu,
  Download,
  FileText,
  Flame,
  Gauge,
  GitCompare,
  Layers,
  LayoutDashboard,
  Moon,
  Play,
  Search,
  Sun,
} from 'lucide-react';
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from './ui/command';

const COMMANDS = [
  { id: 'bench', label: 'Dashboard', icon: LayoutDashboard, hint: 'Start here' },
  { id: 'monitor', label: 'Live Monitor', icon: Activity, hint: 'CPU, RAM & GPU telemetry' },
  { id: 'cpugpu', label: 'CPU vs GPU Arena', icon: GitCompare, hint: 'Head-to-head benchmarks' },
  { id: 'stress', label: 'Stress Lab', icon: Flame, hint: 'Sustained load test' },
  { id: 'sweep', label: 'Scaling Curves', icon: Gauge, hint: 'GPU tipping point' },
  { id: 'extra', label: 'CPU Tests', icon: Layers, hint: 'Sort, schedule & map-reduce' },
  { id: 'cpuz', label: 'CPU-Z Inspector', icon: Cpu, hint: 'Single / multi score' },
  { id: 'history', label: 'Saved Results', icon: FileText, hint: 'Export & compare' },
];

const ACTIONS = [
  { id: 'demo', label: 'Run Full Demo', icon: Play, hint: 'One-click benchmark suite' },
  { id: 'export', label: 'Export PDF Report', icon: Download, hint: 'Save benchmark report' },
  { id: 'theme', label: 'Toggle Theme', icon: Sun, hint: 'Light / dark mode' },
];

export default function CommandPalette({
  open,
  setOpen,
  theme,
  onNavigate,
  onDemo,
  onExport,
  onToggleTheme,
}) {
  const [query, setQuery] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const lower = query.toLowerCase();
  const filtered = COMMANDS.filter(
    (c) => !query || c.label.toLowerCase().includes(lower) || c.hint.toLowerCase().includes(lower)
  );
  const filteredActions = ACTIONS.filter(
    (a) => !query || a.label.toLowerCase().includes(lower) || a.hint.toLowerCase().includes(lower)
  );

  const pick = (id) => {
    setOpen(false);
    setQuery('');
    if (id === 'demo') return onDemo?.();
    if (id === 'export') return onExport?.();
    if (id === 'theme') return onToggleTheme?.();
    onNavigate?.(id);
  };

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput
        ref={inputRef}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Jump to a benchmark, tool or action…"
      />
      <CommandList>
        <CommandEmpty>No matches found.</CommandEmpty>
        {filtered.length > 0 && (
          <>
            <CommandGroup heading="Benchmarks">
              {filtered.map((cmd) => (
                <CommandItem key={cmd.id} onSelect={() => pick(cmd.id)}>
                  <cmd.icon className="w-4 h-4" />
                  {cmd.label}
                  <CommandShortcut>{cmd.hint}</CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandSeparator />
          </>
        )}
        {filteredActions.length > 0 && (
          <CommandGroup heading="Actions">
            {filteredActions.map((act) => {
              const isTheme = act.id === 'theme';
              return (
                <CommandItem key={act.id} onSelect={() => pick(act.id)}>
                  {isTheme ? (theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />) : <act.icon className="w-4 h-4" />}
                  {act.label}
                  {isTheme && <span className="ml-auto text-xs text-muted-foreground">{theme}</span>}
                  <CommandShortcut>{act.hint}</CommandShortcut>
                </CommandItem>
              );
            })}
          </CommandGroup>
        )}
        {!query && (
          <CommandGroup heading="Quick tip">
            <CommandItem disabled>
              <Search className="w-4 h-4" />
              Press <kbd className="rounded bg-muted px-1.5 py-0.5 text-[10px]">⌘K</kbd> to open anywhere
            </CommandItem>
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
}
