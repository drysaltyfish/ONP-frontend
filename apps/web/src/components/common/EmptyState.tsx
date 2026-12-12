import { Notice } from "@/components/common/Notice";
import { Button } from "@/components/ui/button";

/** 空态的一个操作入口；动作由页面给，空态本身只负责把它显示出来。 */
export interface EmptyStateAction {
  label: string;
  onSelect: () => void;
}

export interface EmptyStateProps {
  title: string;
  actions: EmptyStateAction[];
  /** 入口尚未接通后端时的提示：只提示，不发请求（票 06）。 */
  hint?: string | null;
}

/**
 * 空态：只写标题 + 操作入口，不写说明句（约定第 3 条）。
 * 两个以上消费者（应用列表、表列表、记录页）才上升到这里（docs/adr/0003）。
 */
export function EmptyState({ title, actions, hint = null }: EmptyStateProps) {
  return (
    <div className="flex w-full flex-col items-start gap-3 rounded-lg border border-border bg-panel px-6 py-10">
      {/* 页头已有 h1：空态标题降一级，读屏的标题层级才连贯。 */}
      <h2 className="text-base font-medium text-foreground">{title}</h2>
      <div className="flex flex-wrap items-center gap-2">
        {actions.map((action) => (
          <Button key={action.label} variant="outline" size="sm" onClick={action.onSelect}>
            {action.label}
          </Button>
        ))}
      </div>
      {hint === null ? null : <Notice tone="info" title={hint} />}
    </div>
  );
}
