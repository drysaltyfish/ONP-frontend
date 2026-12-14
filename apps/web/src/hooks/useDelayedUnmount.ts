/**
 * 收起动画期间的延迟卸载：先保留内容一个过渡窗口，动画结束后再卸载。
 * 打开时立即挂载；重置走渲染期同步（React 认可的「随 props 调整 state」），
 * 在 effect 里同步 setState 会被 react/set-state-in-effect 拦住。
 */
import { useEffect, useState } from "react";

export function useDelayedUnmount(open: boolean, delayMs = 180): boolean {
  const [state, setState] = useState({ open, mounted: open });
  if (state.open !== open) {
    // 打开要立刻挂载；关闭时先留着，等下面的定时器把它收掉。
    setState({ open, mounted: open || state.mounted });
  }

  useEffect(() => {
    if (open) return;
    const timer = setTimeout(() => {
      setState((current) => (current.open ? current : { ...current, mounted: false }));
    }, delayMs);
    return () => clearTimeout(timer);
  }, [open, delayMs]);

  return state.mounted;
}
