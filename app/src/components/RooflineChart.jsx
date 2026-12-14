import { useMemo } from 'react';
import {
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Line,
} from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';

const TASK_COLOR = { 'vec-add': '#2563eb', reduce: '#16a34a', 'mat-mul': '#f97316', sobel: '#ea580c' };

export function RooflineChart({ points = [], sysInfo }) {
  const series = useMemo(() => {
    return points.map((p) => {
      const intensity = p.bandwidth_gb_s > 0 ? p.gflops / Math.max(p.bandwidth_gb_s, 0.001) : 0;
      return {
        ...p,
        intensity: Number(intensity.toFixed(2)),
        x: Number(intensity.toFixed(2)),
        y: Number(p.gflops.toFixed(2)),
        name: p.task,
      };
    });
  }, [points]);

  const maxIntensity = Math.max(...series.map((s) => s.x), 1);
  const maxGflops = Math.max(...series.map((s) => s.y), 1);

  // Approximate roofline: memory roof = max observed bandwidth (horizontal in GB/s space)
  // Here y-axis is GFLOPS; compute roof = max observed GFLOPS, memory roof slopes with intensity.
  const bandwidthRoof = Math.max(...series.map((s) => s.bandwidth_gb_s), 1);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <CardTitle>Roofline Model</CardTitle>
          <Badge tone="cobalt">Ops/byte vs GFLOPS</Badge>
        </div>
        <div className="text-[11px] text-[var(--text-muted)]">
          Each point is a measured sweep size. Right = compute-heavy, Up = faster. Roof ≈ {bandwidthRoof.toFixed(1)} GB/s memory bandwidth.
        </div>
      </CardHeader>
      <CardContent className="pt-2">
        <ResponsiveContainer width="100%" height={320}>
          <ScatterChart margin={{ top: 20, right: 20, bottom: 40, left: 40 }}>
            <defs>
              <linearGradient id="roofGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#f97316" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#f97316" stopOpacity="0.05" />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--grid-line)" />
            <XAxis dataKey="x" type="number" name="Arithmetic intensity (ops/byte)" stroke="var(--text-secondary)" fontSize={11} />
            <YAxis dataKey="y" type="number" name="GFLOPS" stroke="var(--text-secondary)" fontSize={11} domain={[0, 'auto']} />
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload || payload.length === 0) return null;
                const p = payload[0].payload;
                return (
                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 shadow-lg text-xs">
                    <div className="font-semibold text-[var(--text-primary)] mb-1">{p.name}</div>
                    <div className="space-y-1 font-mono-num">
                      <div className="flex justify-between">
                        <span className="text-[var(--text-secondary)]">Size</span>
                        <span className="text-[var(--text-primary)]">{p.size.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[var(--text-secondary)]">Intensity</span>
                        <span className="text-[var(--text-primary)]">{p.x} ops/byte</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[var(--text-secondary)]">Performance</span>
                        <span className="text-[var(--text-primary)]">{p.y.toFixed(2)} GFLOPS</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[var(--text-secondary)]">Bandwidth</span>
                        <span className="text-[var(--text-primary)]">{p.bandwidth_gb_s.toFixed(2)} GB/s</span>
                      </div>
                    </div>
                  </div>
                );
              }}
            />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            {series.length > 0 && (
              <Line
                type="monotone"
                data={[
                  { x: 0, y: 0 },
                  { x: maxIntensity, y: bandwidthRoof * maxIntensity },
                ]}
                stroke="var(--accent-primary)"
                strokeDasharray="6 4"
                strokeWidth={2}
                dot={false}
                name="Compute roof"
              />
            )}
            {['vec-add', 'reduce', 'mat-mul', 'sobel'].map((task) => {
              const data = series.filter((s) => s.name === task);
              if (data.length === 0) return null;
              return (
                <Scatter
                  key={task}
                  data={data}
                  fill={TASK_COLOR[task]}
                  name={task}
                />
              );
            })}
          </ScatterChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
