// 只读状态行要能被键盘聚焦：带延迟的 tooltip 是这条状态的唯一展开说明，
// 而 `role=status`（`<output>`）本身不是可交互元素，规则表里没有「可聚焦的状态活区」这一档。
// oxlint-disable jsx-a11y/no-noninteractive-tabindex
import { ChevronRightIcon, Columns3Icon, PlusIcon } from "lucide-react";
import type { ReactNode } from "react";

import { AppButton } from "@/components/common/AppButton";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * 降级说明只在悬停/聚焦时出现（带延迟）：解释性文本不与操作并列常驻
 * （约定第 3 条，docs/adr/0010）。
 */
const READ_ONLY_DETAIL = "服务端拒绝了这次写入，整表已切为只读；刷新页面或恢复权限后再试";
const TOOLTIP_DELAY_MS = 600;

export interface RecordsToolbarProps {
  /** 只读状态行的 id：网格用它做 aria-describedby，读屏先读状态再读格。 */
  statusId: string;
  /** 具体的只读原因（服务端 403 之后的整表降级）；为空表示没有状态行可显示。 */
  readOnlyReason: string | null;
  hasNext: boolean;
  onNextPage: () => void;
  /** 新建记录的主操作（票 m2-frontend-04）：空表的入口在空态里，非空表才给工具栏入口。 */
  onCreateRecord?: () => void;
  /** 新建字段（ui-improve-10）：记录页就地加字段，不必退回表列表页的字段管理。 */
  onCreateField?: () => void;
  /** 整表已降级只读时禁用新建入口；按钮状态只是提示，服务端仍是边界。 */
  createDisabled?: boolean;
  /** 工具栏左侧的额外入口（记录页放视图切换与筛选排序）：工具栏只管位置，不解释它的语义。 */
  leading?: ReactNode;
}

/**
 * 只读状态行：只在有具体原因时出现一行，原因是服务端给的原文。
 * 它不放进 role=toolbar——状态不是操作，读屏要能单独播报。
 */
export function ReadOnlyStatus({ id, reason }: { id: string; reason: string }) {
  return (
    <output id={id} className="text-xs text-muted-foreground">
      <TooltipProvider delayDuration={TOOLTIP_DELAY_MS}>
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              tabIndex={0}
              className="rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none"
            >
              {reason}
            </span>
          </TooltipTrigger>
          <TooltipContent>{READ_ONLY_DETAIL}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </output>
  );
}

/**
 * 记录页工具栏：左侧是视图入口，右侧分页与主操作位。
 * 一次性写入事件不在这里（走 Toast）；常驻状态只有「整表为什么只读」这一行。
 */
export function RecordsToolbar({
  statusId,
  readOnlyReason,
  hasNext,
  onNextPage,
  onCreateRecord,
  onCreateField,
  createDisabled = false,
  leading = null,
}: RecordsToolbarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {leading}
      {readOnlyReason === null ? null : <ReadOnlyStatus id={statusId} reason={readOnlyReason} />}
      <div
        role="toolbar"
        aria-label="记录工具栏"
        className="ml-auto flex flex-wrap items-center gap-2"
      >
        {onCreateField === undefined ? null : (
          <AppButton variant="ghost" size="sm" onClick={onCreateField}>
            <Columns3Icon aria-hidden="true" />
            新建字段
          </AppButton>
        )}
        {onCreateRecord === undefined ? null : (
          <AppButton size="sm" disabled={createDisabled} onClick={onCreateRecord}>
            <PlusIcon aria-hidden="true" />
            新建记录
          </AppButton>
        )}
        <AppButton variant="ghost" size="sm" disabled={!hasNext} onClick={onNextPage}>
          下一页
          <ChevronRightIcon aria-hidden="true" />
        </AppButton>
      </div>
    </div>
  );
}
