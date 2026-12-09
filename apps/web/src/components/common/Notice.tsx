import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

export type NoticeTone = "info" | "destructive";

interface NoticeProps {
  tone?: NoticeTone;
  title: string;
  children?: ReactNode;
}

export function Notice({ tone = "info", title, children }: NoticeProps) {
  return (
    <div
      role={tone === "destructive" ? "alert" : "status"}
      className={cn(
        "rounded-md border px-3 py-2 text-sm",
        tone === "info"
          ? "border-border bg-surface-muted text-foreground"
          : "border-destructive text-destructive",
      )}
    >
      <span className="font-medium">{title}</span>
      {children === undefined ? null : (
        <span className="ml-2 text-muted-foreground">{children}</span>
      )}
    </div>
  );
}
