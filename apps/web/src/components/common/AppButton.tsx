import type { ComponentProps } from "react";

import { Button as UiButton } from "@/components/ui/button";
import { cn } from "@/lib/cn";

/**
 * 按钮的仓库外壳：生成件的圆角按上游刻度是 10px，飞书控件是 6px。
 * `components/ui/**` 不手改（约定第 10 条），所以圆角在这里统一收一次，
 * 业务侧只 import 这个，不再各自给按钮补 className。
 *
 * 交互底色也在这里收（ui-improve-16）：生成件的 ghost/outline 悬停走 `--muted`，
 * 与页面底几乎同色，按下去没有手感；中性档改吃 `--surface-hover` / `--surface-pressed`，
 * 主操作与危险档各补一层按下态。
 */
const NEUTRAL_VARIANTS: ReadonlySet<string> = new Set(["ghost", "outline", "secondary"]);

export function AppButton({ className, variant, ...props }: ComponentProps<typeof UiButton>) {
  const neutral = variant === undefined || variant === null || NEUTRAL_VARIANTS.has(variant);
  return (
    <UiButton
      variant={variant}
      className={cn(
        "rounded-sm",
        neutral && "hover:bg-surface-hover active:bg-surface-pressed",
        variant === "default" && "active:bg-primary-hover",
        variant === "destructive" && "active:bg-destructive/30",
        className,
      )}
      {...props}
    />
  );
}
