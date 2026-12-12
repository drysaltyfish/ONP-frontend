import type { ComponentProps } from "react";
import { XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DialogClose, DialogContent } from "@/components/ui/dialog";

export interface AppDialogContentProps extends Omit<
  ComponentProps<typeof DialogContent>,
  "showCloseButton"
> {
  /** 右上角关闭按钮；默认关掉，由容器自己决定收起的入口。 */
  showCloseButton?: boolean;
}

/**
 * 弹层内容的外包层（票 ui-foundation-14 第 6 条）。
 *
 * 生成件的默认关闭按钮把无障碍名称写死成英文 `Close`，放进中文界面会被读屏念成英文，
 * 而 `components/ui/**` 不手改（约定第 10 条）。于是这里统一关掉生成件的按钮、换成中文名，
 * 仓库里的弹层都从这个外壳进——将来有人直接用生成件的默认按钮，英文名会重新漏出来。
 */
export function AppDialogContent({
  showCloseButton = false,
  children,
  ...props
}: AppDialogContentProps) {
  return (
    <DialogContent {...props} showCloseButton={false}>
      {children}
      {showCloseButton ? (
        <DialogClose asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="关闭"
            className="absolute top-2 right-2"
          >
            <XIcon aria-hidden="true" />
          </Button>
        </DialogClose>
      ) : null}
    </DialogContent>
  );
}
