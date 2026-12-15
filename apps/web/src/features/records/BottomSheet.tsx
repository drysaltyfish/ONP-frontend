import type { ReactNode } from "react";

import { AppDialogContent } from "@/components/common/AppDialogContent";
import { AppButton } from "@/components/common/AppButton";
import { Dialog, DialogClose, DialogTitle } from "@/components/ui/dialog";

export interface BottomSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** 关闭后把焦点还到的元素：弹层没有 DialogTrigger，生成件的默认回位对它无效。 */
  returnFocusTo?: HTMLElement | null;
  children: ReactNode;
}

/**
 * 窄屏底部弹层：由 dialog 生成件本地改造而来（票 ui-foundation-10）。
 * 编辑与详情共用同一个容器；Esc 与「关闭」都会收起并把焦点还回原处。
 */
export function BottomSheet({
  open,
  onOpenChange,
  title,
  returnFocusTo = null,
  children,
}: BottomSheetProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <AppDialogContent
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          // 没有回位目标时不拦默认行为：先 preventDefault 再 focus(null) 会把焦点丢在 body 上，
          // 读屏与键盘用户从弹层出来后无处可去。有目标才接管回位。
          if (returnFocusTo === null) return;
          event.preventDefault();
          returnFocusTo.focus();
        }}
        className="fixed bottom-0 left-0 top-auto flex w-full max-w-full translate-x-0 translate-y-0 flex-col gap-0 p-0"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <DialogTitle className="text-sm font-medium">{title}</DialogTitle>
          <DialogClose asChild>
            <AppButton variant="ghost" size="sm">
              关闭
            </AppButton>
          </DialogClose>
        </div>
        <div className="px-4 py-3">{children}</div>
      </AppDialogContent>
    </Dialog>
  );
}
