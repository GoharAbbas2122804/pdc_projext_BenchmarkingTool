export function formatMs(ms) {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return '—';
  if (ms < 1) return `${ms.toFixed(3)} ms`;
  if (ms < 100) return `${ms.toFixed(2)} ms`;
  return `${ms.toFixed(1)} ms`;
}

export function toCsv(rows) {
  if (!rows || rows.length === 0) return '';
  const skip = new Set(['sobel_before', 'sobel_after']);
  const keys = Object.keys(rows[0]).filter((k) => !skip.has(k));
  const header = keys.join(',');
  const lines = rows.map((row) =>
    keys
      .map((k) => {
        const v = row[k] ?? '';
        const s = String(v);
        return s.includes(',') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
      })
      .join(',')
  );
  return [header, ...lines].join('\n');
}

export function toMarkdownTable(rows) {
  if (!rows || rows.length === 0) return '';
  const cols = [
    ['task', 'Task'],
    ['size', 'Size'],
    ['threads', 'Threads'],
    ['adapter_name', 'GPU'],
    ['cpu_seq_ms', 'CPU Seq (ms)'],
    ['cpu_par_ms', 'CPU Par (ms)'],
    ['gpu_total_ms', 'GPU Total (ms)'],
    ['gpu_kernel_ms', 'GPU Kernel (ms)'],
    ['gflops', 'GFLOPS'],
    ['bandwidth_gb_s', 'BW (GB/s)'],
    ['cpu_speedup', 'CPU Speedup'],
    ['gpu_speedup_total', 'GPU Speedup'],
  ];
  const header = `| ${cols.map(([, label]) => label).join(' | ')} |`;
  const sep = `| ${cols.map(() => '---').join(' | ')} |`;
  const body = rows.map((r) => {
    const cells = cols.map(([k]) => {
      const val = r[k];
      if (typeof val === 'number' && !Number.isInteger(val)) return val.toFixed(2);
      return String(val ?? '—');
    });
    return `| ${cells.join(' | ')} |`;
  });
  return [header, sep, ...body].join('\n');
}

export async function exportSvgContainerAsPng(containerEl, defaultName) {
  if (!containerEl || !window.pdcApi) return { saved: false };
  const svg = containerEl.querySelector('svg');
  if (!svg) return { saved: false };

  const clone = svg.cloneNode(true);
  const rect = svg.getBoundingClientRect();
  const width = Math.max(800, Math.round(rect.width));
  const height = Math.max(360, Math.round(rect.height));
  clone.setAttribute('width', width);
  clone.setAttribute('height', height);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  bg.setAttribute('width', '100%');
  bg.setAttribute('height', '100%');
  bg.setAttribute('fill', '#020617');
  clone.insertBefore(bg, clone.firstChild);

  const xml = new XMLSerializer().serializeToString(clone);
  const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = width * 2;
    canvas.height = height * 2;
    const ctx = canvas.getContext('2d');
    ctx.scale(2, 2);
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/png');
    return await window.pdcApi.saveFile({
      defaultName,
      filters: [{ name: 'PNG Image', extensions: ['png'] }],
      content: dataUrl,
      isBase64: true,
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
