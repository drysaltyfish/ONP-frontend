import { Notice } from "@/components/common/Notice";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

/** 试写会解除整表只读，后果要在入口上说明（约定第 3 条「必须写后果」）。 */
const TRIAL_WRITE_CONSEQUENCE = "解除只读：之后可直接编辑单元格，改动会提交到服务端";

export interface RecordsToolbarProps {
  /** 只读原因来自数据层，常驻在工具栏左侧。 */
  readOnlyReason: string | null;
  canEnableWrite: boolean;
  onEnableWrite: () => void;
  hasNext: boolean;
  onNextPage: () => void;
}

/**
 * 记录页工具栏：左侧常驻状态，右侧分页与主操作位。
 * 一次性写入事件不在这里（走 Toast），工具栏只承载「当前是什么状态」。
 */
export function RecordsToolbar({
  readOnlyReason,
  canEnableWrite,
  onEnableWrite,
  hasNext,
  onNextPage,
}: RecordsToolbarProps) {
  return (
    <div role="toolbar" aria-label="记录工具栏" className="flex flex-wrap items-center gap-2">
      {readOnlyReason === null ? null : (
        <div className="min-w-0 flex-1">
          <Notice tone="info" title="只读">
            {readOnlyReason}
          </Notice>
        </div>
      )}
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {canEnableWrite ? (
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="outline" size="sm" onClick={onEnableWrite}>
                  试写
                </Button>
              </TooltipTrigger>
              <TooltipContent>{TRIAL_WRITE_CONSEQUENCE}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        ) : null}
        <Button variant="outline" size="sm" disabled={!hasNext} onClick={onNextPage}>
          下一页
        </Button>
      </div>
    </div>
  );
}
