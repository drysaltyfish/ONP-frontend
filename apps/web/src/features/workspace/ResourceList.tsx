import { FolderIcon, PlusIcon, TableIcon } from "lucide-react";
import { Link } from "react-router";

import { AppButton } from "@/components/common/AppButton";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { Skeleton } from "@/components/common/Skeleton";
import { useDelayedLoading } from "@/hooks/useDelayedLoading";

/**
 * 工作台与应用内两张列表页共用的展示壳：只接收数据与回调（约定第 1 条）。
 * 它留在 workspace 域内——只有这一个域的两个页面消费它（docs/adr/0003 的上升规则）。
 */
export interface ResourceListItem {
  id?: string;
  name?: string;
}

/** 列表上方的新建入口：动作由页面给，展示壳只负责放位置。 */
export interface ResourceListAction {
  label: string;
  onSelect: () => void;
}

/** 每一项自带的操作（如进入该表的字段管理）：动作同样由页面给。 */
export interface ResourceListItemAction {
  label: string;
  onSelect: (id: string) => void;
}

export interface ResourceListProps {
  items: ResourceListItem[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  /** 每一项的跳转地址；没有 id 的项不渲染。 */
  href: (id: string) => string;
  /**
   * 空态标题与入口由页面给：两个列表页的文案不同，展示壳不内联业务名词。
   */
  emptyTitle: string;
  emptyActionLabel: string;
  onEmptyAction: () => void;
  /**
   * 列表非空时的新建入口：空态已经带了一个同名入口，两处不同时出现。
   * 建应用会顺带建默认表，表列表因此几乎不会为空，这个位置才是日常入口。
   */
  action?: ResourceListAction | null;
  /** 每行自带的操作入口；无障碍名称带资源名，避免一屏几十个「字段」按钮。 */
  itemAction?: ResourceListItemAction | null;
  /** 列表项的图标位：两张列表页的资源不同，图标跟着变。 */
  kind?: "app" | "table";
}

export function ResourceList({
  items,
  loading,
  error,
  onRetry,
  href,
  emptyTitle,
  emptyActionLabel,
  onEmptyAction,
  action = null,
  itemAction = null,
  kind = "table",
}: ResourceListProps) {
  const linked = items.filter(
    (item): item is ResourceListItem & { id: string } => item.id !== undefined,
  );
  const ItemIcon = kind === "app" ? FolderIcon : TableIcon;
  // 本机取数常在 10ms 内返回：骨架延迟显形，避免进页面闪一下（用户实测反馈）。
  const showSkeleton = useDelayedLoading(loading);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6">
      {showSkeleton ? <Skeleton variant="list" /> : null}
      {!loading && error !== null ? <ErrorState message={error} onRetry={onRetry} /> : null}
      {!loading && error === null && linked.length === 0 ? (
        <EmptyState
          title={emptyTitle}
          actions={[{ label: emptyActionLabel, onSelect: onEmptyAction }]}
        />
      ) : null}
      {!loading && error === null && linked.length > 0 && action !== null ? (
        <div className="flex justify-end">
          <AppButton size="sm" onClick={action.onSelect}>
            <PlusIcon aria-hidden="true" />
            {action.label}
          </AppButton>
        </div>
      ) : null}
      {!loading && error === null && linked.length > 0 ? (
        <ul className="flex flex-col gap-0.5">
          {linked.map((item) => (
            <li
              key={item.id}
              className="flex items-center gap-2 rounded-md px-2 py-1.5 transition-colors duration-fast hover:bg-accent"
            >
              <Link
                className="flex min-w-0 flex-1 items-center gap-2 rounded-sm text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                to={href(item.id)}
              >
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary"
                >
                  <ItemIcon className="size-4" />
                </span>
                <span className="min-w-0 flex-1 truncate">{item.name ?? item.id}</span>
              </Link>
              {itemAction === null ? null : (
                <AppButton
                  variant="ghost"
                  size="sm"
                  aria-label={itemAction.label + "「" + (item.name ?? item.id) + "」"}
                  onClick={() => itemAction.onSelect(item.id)}
                >
                  {itemAction.label}
                </AppButton>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
