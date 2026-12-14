import { useState, type ReactNode } from "react";

import { AppButton } from "@/components/common/AppButton";

import { BottomSheet } from "@/features/records/BottomSheet";

export interface ViewConfigSheetProps {
  children: ReactNode;
}

/**
 * 窄屏的「视图配置」抽屉：装载工具栏在宽屏上常驻的内容——视图切换与维护、
 * 筛选与排序（票 m2-frontend-07）、分页与只读说明（约定第 4 条，票 ui-foundation-10）。
 * 分组与列显隐留给后续里程碑。
 */
export function ViewConfigSheet({ children }: ViewConfigSheetProps) {
  const [open, setOpen] = useState(false);
  const [returnFocusTo, setReturnFocusTo] = useState<HTMLElement | null>(null);

  return (
    <>
      <AppButton
        variant="outline"
        size="sm"
        onClick={(event) => {
          setReturnFocusTo(event.currentTarget);
          setOpen(true);
        }}
      >
        视图配置
      </AppButton>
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
