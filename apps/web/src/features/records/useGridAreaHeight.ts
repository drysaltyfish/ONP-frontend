import { useCallback, useEffect, useRef, useState } from "react";

/** jsdom 量不到布局时的兜底：与 Grid 的缺省视口高度一致（票 ui-foundation-07/08）。 */
export const FALLBACK_GRID_HEIGHT = 480;

export interface GridAreaHeight {
  /** 网格容器的 ref 回调：容器由 flex 决定高度，不随网格自身定高变化，量它不会形成循环。 */
  gridAreaRef: (node: HTMLDivElement | null) => void;
  height: number;
}

/**
 * 记录页的网格高度：网格按像素定高（虚拟器要读数），高度归页面持有。
 * 用 ref 回调挂测量：加载/错误/空态时网格还没进 DOM，effect 只跑一次会永远量不到。
 */
export function useGridAreaHeight(): GridAreaHeight {
  const [height, setHeight] = useState(FALLBACK_GRID_HEIGHT);
  const observerRef = useRef<ResizeObserver | null>(null);

  const gridAreaRef = useCallback((node: HTMLDivElement | null) => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    if (node === null) return;
    const measure = () => {
      const measured = Math.round(node.getBoundingClientRect().height);
      setHeight(measured > 0 ? measured : FALLBACK_GRID_HEIGHT);
    };
    measure();
    // jsdom 没有布局也没有 ResizeObserver：保留兜底值，浏览器里随窗口与工具栏变化。
    if (typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    observerRef.current = observer;
  }, []);

  useEffect(() => () => observerRef.current?.disconnect(), []);

  return { gridAreaRef, height };
}
