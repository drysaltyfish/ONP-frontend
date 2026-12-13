import { Notice } from "@/components/common/Notice";

/** 没有降级时的稳定空数组：默认参数每渲染新建一个数组会让下游比较失效。 */
const NO_WARNINGS: readonly string[] = [];

export interface ViewWarningsProps {
  /** 服务端 warnings[] 的可读说明（已由数据层按 code 翻译）；空表示没有降级。 */
  warnings?: readonly string[];
}

/**
 * 视图配置降级的统一通道（票 m2-frontend-17）：表格、看板、日历、甘特与分组共用这一份呈现。
 * 它是常驻状态（role=status），与加载错误（role=alert）分开：配置降级不该看起来像请求失败。
 */
export function ViewWarnings({ warnings = NO_WARNINGS }: ViewWarningsProps) {
  if (warnings.length === 0) return null;
  return (
    <Notice tone="info" title="视图配置已降级">
      {warnings.join("；")}
    </Notice>
  );
}
