import { MenuIcon, XIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useLocation } from "react-router";

import { AppDialogContent } from "@/components/common/AppDialogContent";
import { SidebarNav, type ShellNavItem } from "@/components/shell/SidebarNav";
import { AppButton } from "@/components/common/AppButton";
import { Dialog, DialogClose, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export interface NavigationDrawerProps {
  apps: ShellNavItem[];
  /** 当前页所在的应用：侧栏据此给祖先标记。 */
  ancestorAppId: string | null;
  /** 侧栏里展开的应用；一次只有一个。 */
  expandedAppId: string | null;
  /** 展开应用的表区：取数在外壳那一层，抽屉只转交。 */
  renderTables: (appId: string, onNavigate?: () => void) => ReactNode;
  onToggleApp: (appId: string) => void;
}

/**
 * 窄屏的导航抽屉：本地包一层生成件（dialog），把侧栏收进左侧浮层（docs/adr/0008）。
 * 触发器就是顶栏的「打开导航」；Radix 负责焦点陷阱，并在关闭（含 Esc）后把焦点还给触发器。
 * 选中链接后立即收起：否则抽屉会盖住刚进入的表格，用户还得再点一次关闭。
 */
export function NavigationDrawer(props: NavigationDrawerProps) {
  const location = useLocation();

  // 路由一变就换 key 重挂：抽屉的开关状态随重挂归零。
  // 展开状态在布局层，不随抽屉重挂丢失，展开应用时抽屉也不会被外壳重挂顶掉。
  return <NavigationDialog key={location.pathname} {...props} />;
}

function NavigationDialog({
  apps,
  ancestorAppId,
  expandedAppId,
  renderTables,
  onToggleApp,
}: NavigationDrawerProps) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {/* 抽屉只在窄屏出现：触发器只留图标，文字留给读屏，顶栏才放得下用户区。 */}
        <AppButton variant="ghost" size="icon-sm">
          <MenuIcon aria-hidden="true" />
          <span className="sr-only">打开导航</span>
        </AppButton>
      </DialogTrigger>
      <AppDialogContent
        aria-describedby={undefined}
        className="fixed top-0 left-0 flex h-full w-60 max-w-full translate-x-0 translate-y-0 flex-col gap-0 rounded-none p-0 data-open:slide-in-from-left-4 data-closed:slide-out-to-left-4"
      >
        <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border bg-surface px-3">
          <DialogTitle className="text-sm font-semibold">导航</DialogTitle>
          <DialogClose asChild>
            <AppButton variant="ghost" size="icon-sm" aria-label="关闭">
              <XIcon aria-hidden="true" />
            </AppButton>
          </DialogClose>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <SidebarNav
            apps={apps}
            ancestorAppId={ancestorAppId}
            expandedAppId={expandedAppId}
            renderTables={renderTables}
            onToggleApp={onToggleApp}
            onNavigate={() => setOpen(false)}
            className="w-full border-r-0"
          />
        </div>
      </AppDialogContent>
    </Dialog>
  );
}
