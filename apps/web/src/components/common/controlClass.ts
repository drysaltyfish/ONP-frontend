/**
 * 原生输入框与下拉的共用样式（components/ui 没有生成 input / select，约定第 2、10 条）。
 * 两档高度对应两处用法：表单与弹层用标准档，工具栏用紧凑档（与按钮 sm 同高）。
 * 样式串只在这里写一次，避免同一串 class 在各处复制后分叉。
 */
const CONTROL_BASE =
  "w-full rounded-sm border border-border bg-surface text-sm text-foreground outline-none transition-colors duration-fast placeholder:text-tertiary-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-muted-foreground";

/** 表单与弹层里的标准控件（36px 高）。 */
export const CONTROL_CLASS = "h-9 px-3 " + CONTROL_BASE;

/** 工具栏里的紧凑控件（32px 高）。 */
export const COMPACT_CONTROL_CLASS = "h-8 px-2 " + CONTROL_BASE;
