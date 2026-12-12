import { useId } from "react";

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
 */
export function NavigationDrawer({ apps, currentAppId, tables }: NavigationDrawerProps) {
  const sidebarId = useId();

  return (
    <Dialog>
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
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
