/**
 * 载入骨架的延迟显形：本机后端常在 10ms 内返回，立刻画骨架只会闪一下（用户实测反馈）。
 * 延迟窗口内的加载不画骨架，超过 window 才认为这一次真的慢。
 *
 * 重置走渲染期同步（React 认可的「随 props 调整 state」）：在 effect 里同步 setState 会被 react/set-state-in-effect 拦住。
 */
import { useEffect, useState } from "react";

export function useDelayedLoading(loading: boolean, delayMs = 150): boolean {
  const [state, setState] = useState({ loading, visible: false });
  if (state.loading !== loading) setState({ loading, visible: false });

  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => {
      setState((current) => (current.loading ? { ...current, visible: true } : current));
    }, delayMs);
    return () => clearTimeout(timer);
  }, [loading, delayMs]);

  return loading && state.visible;
}
