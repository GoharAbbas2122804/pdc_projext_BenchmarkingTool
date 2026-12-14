import test from 'node:test';
import assert from 'node:assert/strict';
import { formatMs, toCsv, toMarkdownTable } from './export.js';

test('formatMs formats sub-millisecond, normal, and large values', () => {
  assert.equal(formatMs(null), '—');
  assert.equal(formatMs(undefined), '—');
  assert.equal(formatMs(Number.NaN), '—');
  assert.equal(formatMs(0.4567), '0.457 ms');
  assert.equal(formatMs(12.345), '12.35 ms');
  assert.equal(formatMs(250.78), '250.8 ms');
});

test('toCsv escapes commas and excludes sobel pixel arrays', () => {
  const csv = toCsv([
    {
      task: 'sobel',
      size: 128,
      adapter_name: 'NVIDIA, MX250',
      sobel_before: [1, 2, 3],
      sobel_after: [4, 5, 6],
    },
  ]);
  assert.equal(csv.includes('sobel_before'), false);
  assert.equal(csv.includes('sobel_after'), false);
  assert.equal(csv.includes('"NVIDIA, MX250"'), true);
});

test('toMarkdownTable formats metrics cleanly with bandwidth_gb_s', () => {
  const md = toMarkdownTable([
    {
      task: 'matmul',
      size: 512,
      threads: 8,
      adapter_name: 'MX250',
      cpu_seq_ms: 120.4,
      cpu_par_ms: 32.1,
      gpu_total_ms: 8.5,
      gpu_kernel_ms: 4.2,
      gflops: 31.5,
      bandwidth_gb_s: 12.4,
      cpu_speedup: 3.75,
      gpu_speedup_total: 14.16,
    },
  ]);
  assert.match(md, /\| Task \| Size \|/);
  assert.match(md, /\| matmul \| 512 \| 8 \| MX250 \|/);
  assert.match(md, /12\.40/);
});
