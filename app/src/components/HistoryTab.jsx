import { useState } from 'react';
import { Download, FileText, Trash2, GitCompare, History } from 'lucide-react';
import { formatMs, toCsv, toMarkdownTable } from '../utils/export';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Badge } from './ui/badge';
import { EmptyState, PageHeader } from './PageHeader';

const TASK_LABELS = {
  'mat-mul': '3D & AI Math',
  'vec-add': 'Memory Speed',
  reduce: 'Data Summary',
  sobel: 'Image Filter',
};

export default function HistoryTab({ runs, onClear, onCompare }) {
  const [statusMsg, setStatusMsg] = useState(null);

  const exportData = async (type) => {
    if (!window.pdcApi || runs.length === 0) return;
    let defaultName = 'vectra-results.csv';
    let filters = [{ name: 'CSV', extensions: ['csv'] }];
    let content = '';

    if (type === 'csv') {
      content = toCsv(runs);
    } else if (type === 'json') {
      defaultName = 'vectra-results.json';
      filters = [{ name: 'JSON', extensions: ['json'] }];
      content = JSON.stringify(runs, null, 2);
    } else if (type === 'md') {
      defaultName = 'vectra-report.md';
      filters = [{ name: 'Markdown', extensions: ['md'] }];
      content = toMarkdownTable(runs);
    }

    const res = await window.pdcApi.saveFile({
      defaultName,
      filters,
      content,
      isBase64: false,
    });
    if (res?.saved) {
      setStatusMsg(`Saved to ${res.filePath}`);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={History}
        title="Saved Results"
        description="Persist, export, and compare benchmark runs for your report and viva demo."
        actions={
          <>
            <Badge tone="emerald">{runs.length} runs</Badge>
            <Button variant="secondary" size="sm" onClick={() => exportData('csv')} disabled={runs.length === 0}>
              <Download className="w-3.5 h-3.5" />
              CSV
            </Button>
            <Button variant="secondary" size="sm" onClick={() => exportData('json')} disabled={runs.length === 0}>
              <Download className="w-3.5 h-3.5" />
              JSON
            </Button>
            <Button variant="secondary" size="sm" onClick={() => exportData('md')} disabled={runs.length === 0}>
              <FileText className="w-3.5 h-3.5" />
              Markdown
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onCompare?.(runs.slice(0, 2))}
              disabled={!onCompare || runs.length < 2}
            >
              <GitCompare className="w-3.5 h-3.5" />
              Compare
            </Button>
            <Button variant="danger" size="sm" onClick={onClear} disabled={runs.length === 0}>
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </Button>
          </>
        }
      />

      {statusMsg && (
        <Card className="px-4 py-2 text-xs border-[var(--border-emerald)] text-[var(--accent-primary)]">
          {statusMsg}
        </Card>
      )}

      <Card className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="hairline-b bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
            <tr>
              <th className="px-4 py-3 font-medium">Test</th>
              <th className="px-4 py-3 font-medium">Size</th>
              <th className="px-4 py-3 font-medium">Graphics Card</th>
              <th className="px-4 py-3 font-medium">1 CPU Core</th>
              <th className="px-4 py-3 font-medium">All CPU Cores</th>
              <th className="px-4 py-3 font-medium">GPU</th>
              <th className="px-4 py-3 font-medium">GPU Speedup</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)] font-mono-num">
            {runs.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-6">
                  <EmptyState
                    title="No results yet"
                    description="Run a benchmark from Dashboard or click Demo in the top bar to populate this table."
                  />
                </td>
              </tr>
            ) : (
              runs.map((r, i) => (
                <tr key={`${r.timestamp || i}-${i}`} className="hover:bg-[var(--bg-pill)]">
                  <td className="px-4 py-2.5 font-sans font-medium text-[var(--accent-primary)]">
                    {TASK_LABELS[r.task] || r.task}
                  </td>
                  <td className="px-4 py-2.5 text-[var(--text-primary)]">{r.size?.toLocaleString()}</td>
                  <td className="px-4 py-2.5 font-sans text-[var(--text-secondary)]">{r.adapter_name}</td>
                  <td className="px-4 py-2.5 text-[var(--accent-amber)]">{formatMs(r.cpu_seq_ms)}</td>
                  <td className="px-4 py-2.5 text-[var(--accent-cobalt)]">{formatMs(r.cpu_par_ms)}</td>
                  <td className="px-4 py-2.5 text-[var(--accent-primary)]">{formatMs(r.gpu_kernel_ms)}</td>
                  <td className="px-4 py-2.5 font-semibold text-[var(--text-primary)]">
                    {r.gpu_speedup_total?.toFixed(1)}x faster
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
