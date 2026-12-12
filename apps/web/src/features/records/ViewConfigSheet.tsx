import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";

import { BottomSheet } from "@/features/records/BottomSheet";

export interface ViewConfigSheetProps {
  children: ReactNode;
}

/**
 * 窄屏的「视图配置」抽屉：本票只装载工具栏已有内容（只读说明、分页），
 * 筛选、排序、分组属于后续里程碑（票 ui-foundation-10）。
 */
export function ViewConfigSheet({ children }: ViewConfigSheetProps) {
  const [open, setOpen] = useState(false);
  const [returnFocusTo, setReturnFocusTo] = useState<HTMLElement | null>(null);

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={(event) => {
          setReturnFocusTo(event.currentTarget);
          setOpen(true);
        }}
      >
        视图配置
      </Button>
      <BottomSheet
        open={open}
        onOpenChange={setOpen}
        title="视图配置"
        returnFocusTo={returnFocusTo}
      >
        {children}
      </BottomSheet>
    </>
  );
}
