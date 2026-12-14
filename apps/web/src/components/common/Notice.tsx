import type { ReactNode } from "react";
import { CircleAlertIcon, InfoIcon } from "lucide-react";

import { cn } from "@/lib/cn";

export type NoticeTone = "info" | "destructive";

interface NoticeProps {
  tone?: NoticeTone;
  title: string;
  children?: ReactNode;
}

/**
 * 提示条：两档各带一层浅底，标题与正文同一行。
 * 信息档用主色浅底加主色图标，危险档用危险浅底加危险图标——底色区分后果，
 * 不只靠文字颜色（约定第 3 条：错误必须保留）。
 */
export function Notice({ tone = "info", title, children }: NoticeProps) {
  const Icon = tone === "info" ? InfoIcon : CircleAlertIcon;
  return (
    <div
      role={tone === "destructive" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-md px-3 py-2 text-sm",
        tone === "info"
          ? "bg-primary-soft text-foreground"
          : "bg-destructive-soft text-destructive",
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn("mt-0.5 size-4 shrink-0", tone === "info" && "text-primary")}
      />
      <span className="min-w-0">
        <span className="font-medium">{title}</span>
        {children === undefined ? null : (
          <span className={cn("ml-2", tone === "info" ? "text-muted-foreground" : undefined)}>
            {children}
          </span>
        )}
      </span>
    </div>
  );
}
