/**
 * 帧延迟分位：网格 PoC 的 p50 / p95 计算。
 * 它跟着网格模块走——lib/ 只放与网格无关的纯函数（docs/adr/0003 的目录边界）。
 */
export function percentile(samples: number[], p: number): number {
  if (samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length) - 1;
  const index = Math.min(Math.max(rank, 0), sorted.length - 1);
  return sorted[index] ?? 0;
}
