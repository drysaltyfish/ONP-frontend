import { useEffect, useRef, type ReactNode } from "react";
import { useLocation } from "react-router";

/**
 * 路由切换的进场过渡：内容轻微上移淡入，避免新页面「啪」地贴上来。
 * 动画类由 tokens.css 的 page-enter 工具类定义；这里只负责在换路由时重启动画，
 * 不 remount 子树——重挂会让页面的取数重新开始，反而更闪。
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (node === null) return;
    node.classList.remove("page-enter");
    // 读一次布局，浏览器才会把「移除类」当成一次样式变更，动画才能重新开始。
    void node.offsetWidth;
    node.classList.add("page-enter");
  }, [pathname]);

  return (
    <div ref={ref} className="flex min-h-0 flex-1 flex-col page-enter">
      {children}
    </div>
  );
}
