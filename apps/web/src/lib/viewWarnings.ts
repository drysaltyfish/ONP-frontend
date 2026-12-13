/**
 * 视图配置降级的可读文案（票 m2-frontend-16）。
 * 服务端 warnings[] 的 message 是英文（后端 docs/views.md「降级」），界面只消费 code；
 * 未知 code 给一条通用降级说明，不把英文原文漏到界面上。
 */
const VIEW_WARNING_TEXT: Record<string, string> = {
  "view.field_deleted": "视图引用的字段已删除，相关配置已忽略",
  "view.config_degraded": "视图引用的字段类型已改变，相关配置已忽略",
  "view.subject_deleted": "视图共享的主体已删除，可见范围已收窄",
};

const GENERIC_WARNING_TEXT = "视图配置已降级，部分设置已忽略";

export function viewWarningText(code: string | undefined): string {
  if (code === undefined) return GENERIC_WARNING_TEXT;
  return VIEW_WARNING_TEXT[code] ?? GENERIC_WARNING_TEXT;
}

/** 一次取数的 warnings[] → 可读说明；当前页与累积页两个 hook 共用这一条投影。 */
export function viewWarningsText(warnings: readonly { code?: string }[] | undefined): string[] {
  return (warnings ?? []).map((warning) => viewWarningText(warning.code));
}
