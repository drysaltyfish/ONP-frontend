import type { ComponentProps } from "react";
import { XIcon } from "lucide-react";

import { AppButton } from "@/components/common/AppButton";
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
 *
 * 圆角与阴影也在这里收一次：弹层是唯一「离开页面」的东西，阴影只给它。
 */
export function AppDialogContent({
  showCloseButton = false,
  children,
  className,
  ...props
}: AppDialogContentProps) {
  return (
    <DialogContent
      {...props}
      className={"rounded-xl shadow-popover " + (className ?? "")}
      showCloseButton={false}
    >
      {children}
      {showCloseButton ? (
        <DialogClose asChild>
          <AppButton
            variant="ghost"
            size="icon-sm"
            aria-label="关闭"
            className="absolute top-2 right-2"
          >
            <XIcon aria-hidden="true" />
          </AppButton>
        </DialogClose>
      ) : null}
    </DialogContent>
  );
}
