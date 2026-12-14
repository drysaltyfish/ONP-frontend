import type { ComponentProps } from "react";

import { Button as UiButton } from "@/components/ui/button";
import { cn } from "@/lib/cn";

/**
 * 按钮的仓库外壳：生成件的圆角按上游刻度是 10px，飞书控件是 6px。
 * `components/ui/**` 不手改（约定第 10 条），所以圆角在这里统一收一次，
 * 业务侧只 import 这个，不再各自给按钮补 className。
 */
export function AppButton({ className, ...props }: ComponentProps<typeof UiButton>) {
  return <UiButton className={cn("rounded-sm", className)} {...props} />;
}
