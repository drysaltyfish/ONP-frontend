import { ChevronRightIcon, FolderIcon } from "lucide-react";
import { useId, type KeyboardEvent, type ReactNode } from "react";
import { NavLink } from "react-router";

import { cn } from "@/lib/cn";
import { appTablesPath } from "@/lib/paths";
import { useDelayedUnmount } from "@/hooks/useDelayedUnmount";

/** 侧栏里的一项：id 必填；名称缺失时已由外壳退化为 id。 */
export interface ShellNavItem {
  id: string;
  name: string;
}

export interface SidebarNavProps {
  apps: ShellNavItem[];
  /** 当前页所在的应用（进入某张表后才有值）：用于祖先标记，不占 aria-current。 */
  ancestorAppId: string | null;
  /** 展开的应用；一次只有一个（手风琴），表只按它取。 */
  expandedAppId: string | null;
  /**
   * 展开应用的表区：取数在 app/ 那一层（hooks 是唯一数据源，约定第 1 条），
   * 这里只负责把它挂到对应应用下面，并把抽屉的收起动作交进去。
   */
  renderTables: (appId: string, onNavigate?: () => void) => ReactNode;
  onToggleApp: (appId: string) => void;
  /** 点链接后的通知：窄屏抽屉靠它收起（宽屏侧栏不传）。 */
  onNavigate?: () => void;
  /** 容器类名的补充：抽屉里要撑满宽度、不带右分隔（宽屏侧栏不传）。 */
  className?: string;
}

/**
 * 应用行的三种状态：当前页（浅蓝底 + 蓝色文字）、祖先（只加字重，不占底色）、其余（次要色）。
 * aria-current 只留给当前页那一层，祖先另用 data 属性（票面「当前项语义」）。
 */
function appClass(isActive: boolean, ancestor: boolean): string {
  return cn(
    "flex min-w-0 flex-1 items-center gap-2 truncate rounded-md px-2 py-1.5 text-sm transition-colors duration-fast",
    isActive
      ? "bg-primary-soft font-medium text-primary"
      : ancestor
        ? "font-medium text-foreground hover:bg-accent"
        : "text-muted-foreground hover:bg-accent hover:text-foreground",
  );
}

/**
 * 侧栏是「应用 → 表」的可展开树（票面模型 1）。
 * 当前页由 NavLink 的 aria-current 标出，祖先应用另有一套标记，不抢 aria-current（约定第 4 条）。
 * 纯展示：数据与事件都由外壳给（约定第 1 条）。
 */
export function SidebarNav({
  apps,
  ancestorAppId,
  expandedAppId,
  renderTables,
  onToggleApp,
  onNavigate,
  className,
}: SidebarNavProps) {
  // aria-controls 的目标按应用序号生成：应用 id 里可能有任意字符，不拿它拼元素 id。
  const baseId = useId();

  return (
    <nav
      aria-label="应用与数据表"
      className={cn(
        "w-60 shrink-0 overflow-y-auto border-r border-border bg-surface-muted px-2 py-3",
        className,
      )}
    >
      <h2 className="px-2 pb-1.5 text-xs font-medium text-tertiary-foreground">应用</h2>
      <ul className="flex flex-col gap-0.5">
        {apps.map((app, index) => {
          const expanded = expandedAppId === app.id;
          const ancestor = ancestorAppId === app.id;
          const regionId = baseId + "-tables-" + index;

          // ←/→ 只管展开与收起；Enter 由链接（进入应用）与按钮（切换）各自处理。
          const onRowKeyDown = (event: KeyboardEvent<HTMLElement>) => {
            if (event.key === "ArrowRight" && !expanded) {
              event.preventDefault();
              onToggleApp(app.id);
            } else if (event.key === "ArrowLeft" && expanded) {
              event.preventDefault();
              onToggleApp(app.id);
            }
          };

          return (
            <li key={app.id}>
              {/* 箭头贴在行右缘、与应用行同一片底色：整行是一个连续的可点区域，
               * 不再有独立的小方块分隔。链接与按钮各自保留可访问名。 */}
              <div className="relative flex items-center">
                <NavLink
                  end
                  to={appTablesPath(app.id)}
                  onClick={onNavigate}
                  onKeyDown={onRowKeyDown}
                  // 祖先应用没有对应的 ARIA 状态（aria-current 只给当前页），
                  // 用一个数据属性让样式与用例共用同一个标记；jsdom 看不到视觉样式。
                  data-current-ancestor={ancestor ? "true" : undefined}
                  className={({ isActive }) => cn(appClass(isActive, ancestor), "w-full pr-7")}
                >
                  <FolderIcon aria-hidden="true" className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{app.name}</span>
                </NavLink>
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-controls={regionId}
                  aria-label={"「" + app.name + "」的表"}
                  onClick={() => onToggleApp(app.id)}
                  onKeyDown={onRowKeyDown}
                  className="absolute inset-y-0 right-0 flex w-7 items-center justify-center rounded-md text-tertiary-foreground transition-colors duration-fast hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none"
                >
                  <ChevronRightIcon
                    aria-hidden
                    className={cn(
                      "size-4 transition-transform duration-fast",
                      expanded && "rotate-90",
                    )}
                  />
                </button>
              </div>
              <TablesRegion
                id={regionId}
                expanded={expanded}
                render={() => renderTables(app.id, onNavigate)}
              />
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * 应用下的表区：展开与收起走高度过渡（票 ui-improve-12）。
 *
 * 收起时用 aria-hidden + inert 退出无障碍树与 Tab 序，而不是 display:none——
 * 后者一换状态就没有动画；同时 aria-controls 的目标元素始终在。
 * 内容在收起后再留一个过渡窗口才卸载，动画期间不会只是一块空盒子。
 */
function TablesRegion({
  id,
  expanded,
  render,
}: {
  id: string;
  expanded: boolean;
  render: () => ReactNode;
}) {
  const mounted = useDelayedUnmount(expanded, 180);

  return (
    <div
      className="grid transition-[grid-template-rows] duration-base ease-standard motion-reduce:transition-none"
      style={{ gridTemplateRows: expanded ? "1fr" : "0fr" }}
    >
      <ul
        id={id}
        aria-hidden={!expanded}
        inert={!expanded}
        className="mt-0.5 flex min-h-0 flex-col gap-0.5 overflow-hidden pl-6"
      >
        {mounted ? render() : null}
      </ul>
    </div>
  );
}
