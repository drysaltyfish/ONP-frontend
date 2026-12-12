import { useId } from "react";

import { Button } from "@/components/ui/button";

/** 试写会解除整表只读，后果要在入口上说明（约定第 3 条「必须写后果」）。 */
const TRIAL_WRITE_CONSEQUENCE = "解除只读：之后可直接编辑单元格，改动会提交到服务端";

export interface RecordsToolbarProps {
  canEnableWrite: boolean;
  onEnableWrite: () => void;
  hasNext: boolean;
  onNextPage: () => void;
}

/**
 * 记录页工具栏：右侧分页与主操作位；只读状态由 RecordsView 常驻在网格上方。
 * 一次性写入事件不在这里（走 Toast），工具栏只承载「当前是什么状态」。
 * 「试写」的后果写成常驻文案而不是 Tooltip：触屏与键盘看不到悬停提示（约定第 3 条）。
 */
export function RecordsToolbar({
  canEnableWrite,
  onEnableWrite,
  hasNext,
  onNextPage,
}: RecordsToolbarProps) {
  const consequenceId = useId();

  return (
    <div role="toolbar" aria-label="记录工具栏" className="flex flex-wrap items-center gap-2">
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {canEnableWrite ? (
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={onEnableWrite}
              aria-describedby={consequenceId}
            >
              试写
            </Button>
            <span id={consequenceId} className="text-xs text-muted-foreground">
              {TRIAL_WRITE_CONSEQUENCE}
            </span>
          </>
        ) : null}
        <Button variant="outline" size="sm" disabled={!hasNext} onClick={onNextPage}>
          下一页
        </Button>
      </div>
    </div>
  );
}
