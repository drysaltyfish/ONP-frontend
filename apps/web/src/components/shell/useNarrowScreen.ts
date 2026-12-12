import { useEffect, useState } from "react";

/** 窄屏断点：小于 480px 时侧栏收进抽屉（docs/adr/0008）。断点只在处定义，页面不写数值。 */
export const NARROW_SCREEN_QUERY = "(max-width: 479.98px)";

function prefersNarrow(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia(NARROW_SCREEN_QUERY).matches;
}

/**
 * 侧栏的两档：宽屏常驻、窄屏收起。查询不可用时按宽屏处理——宁可多显示导航，也不要在
 * 支持 media query 的浏览器之外把入口藏掉。
 */
export function useNarrowScreen(): boolean {
  const [narrow, setNarrow] = useState(prefersNarrow);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const list = window.matchMedia(NARROW_SCREEN_QUERY);
    const onChange = () => setNarrow(list.matches);
    onChange();
    list.addEventListener("change", onChange);
    return () => list.removeEventListener("change", onChange);
  }, []);

  return narrow;
}
