import { AppButton } from "@/components/common/AppButton";
import { Notice } from "@/components/common/Notice";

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
 * 不带边框与底色：空态是内容区里的一块留白，再套一层卡片只会多一圈线。
 */
export function EmptyState({ title, actions, hint = null }: EmptyStateProps) {
  return (
    <div className="flex w-full flex-col items-center gap-3 px-6 py-16">
      {/* 页头已有 h1：空态标题降一级，读屏的标题层级才连贯。 */}
      <h2 className="text-base font-medium text-muted-foreground">{title}</h2>
      <div className="flex flex-wrap items-center gap-2">
        {actions.map((action) => (
          <AppButton key={action.label} variant="outline" size="sm" onClick={action.onSelect}>
            {action.label}
          </AppButton>
        ))}
      </div>
      {hint === null ? null : <Notice tone="info" title={hint} />}
    </div>
  );
}
