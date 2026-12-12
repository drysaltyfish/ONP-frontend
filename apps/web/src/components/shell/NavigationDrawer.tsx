import { useId, useState } from "react";
import { useLocation } from "react-router";

import { SidebarNav, type ShellNavItem } from "@/components/shell/SidebarNav";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export interface NavigationDrawerProps {
  apps: ShellNavItem[];
  currentAppId: string | null;
  tables: ShellNavItem[];
}

/**
 * 窄屏的导航抽屉：本地包一层生成件（dialog），把侧栏收进左侧浮层（docs/adr/0008）。
 * 触发器就是顶栏的「打开导航」；Radix 负责焦点陷阱，并在关闭（含 Esc）后把焦点还给触发器。
 * 选中链接后立即收起：否则抽屉会盖住刚进入的表格，用户还得再点一次关闭。
 */
export function NavigationDrawer({ apps, currentAppId, tables }: NavigationDrawerProps) {
  const location = useLocation();

  // 路由一变就换 key 重挂：展开状态随重挂归零，不必在 effect 里追路由；
  // 同路径点击不换 key，由链接的 onNavigate 收起。
  return (
    <NavigationDialog
      key={location.pathname}
      apps={apps}
      currentAppId={currentAppId}
      tables={tables}
    />
  );
}

function NavigationDialog({ apps, currentAppId, tables }: NavigationDrawerProps) {
  const sidebarId = useId();
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          打开导航
        </Button>
      </DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        showCloseButton={false}
        className="fixed top-0 left-0 flex h-full w-56 max-w-full translate-x-0 translate-y-0 flex-col gap-0 rounded-none p-0"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border bg-surface px-3 py-2">
          <DialogTitle className="text-sm font-medium">导航</DialogTitle>
          <DialogClose asChild>
            <Button variant="ghost" size="sm">
              关闭
            </Button>
          </DialogClose>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <SidebarNav
            id={sidebarId}
            visible
            apps={apps}
            currentAppId={currentAppId}
            tables={tables}
            onNavigate={() => setOpen(false)}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
