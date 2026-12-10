import { useCallback, useState } from "react";

/**
 * 帧延迟采样：从 scroll 事件到下一帧回调的耗时。
 * 它不是浏览器的 paint 时间，但能在没有性能面板时给出可复现的相对指标。
 */
export function useFrameLatency(limit: number = 120) {
  const [samples, setSamples] = useState<number[]>([]);

  const markScroll = useCallback(() => {
    const startedAt = performance.now();
    requestAnimationFrame(() => {
      const elapsed = performance.now() - startedAt;
      setSamples((previous) => {
        const next = [...previous, elapsed];
        return next.length > limit ? next.slice(next.length - limit) : next;
      });
    });
  }, [limit]);

  const reset = useCallback(() => setSamples([]), []);

  return { samples, markScroll, reset };
}
