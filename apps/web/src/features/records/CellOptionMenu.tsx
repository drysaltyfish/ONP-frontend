import { CheckIcon } from "lucide-react";
import { useSyncExternalStore } from "react";

import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import type { EditSession } from "@/grid/editSession";
import { fieldRegistry } from "@/grid/fields/registry";
import type { CellViewField } from "@/grid/types";
import { cn } from "@/lib/cn";

export interface CellOptionMenuProps {
  field: CellViewField;
  /** 单元格在视口里的位置：下拉贴着这一格出现。 */
  anchor: DOMRect;
  /** 浮层编辑会话；打开由调用方在激活时发起，关闭与成功由会话快照驱动。 */
  session: EditSession;
}

/**
 * 桌面态的选项下拉：单选点一次即提交并关闭；多选逐项切换、每次改动都写回，菜单留着。
 * 草稿、提交、失败回滚与只读由编辑会话持有，这里只渲染快照与转交点击。
 */
export function CellOptionMenu({ field, anchor, session }: CellOptionMenuProps) {
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const registration = fieldRegistry.get(field.type);
  const multi = registration.editControl === "multi_option";
  if (snapshot.phase === "idle") return null;

  const draft = snapshot.draft;
  const pending = snapshot.phase === "submitting";
  const readonly = snapshot.phase === "readonly";
  const selected = (optionId: string): boolean =>
    multi ? Array.isArray(draft) && draft.includes(optionId) : draft === optionId;
  const hasValue = multi ? Array.isArray(draft) && draft.length > 0 : draft !== "";
  const nextDraft = (optionId: string): unknown => {
    if (!multi) return optionId;
    const current = Array.isArray(draft)
      ? draft.filter((item): item is string => typeof item === "string")
      : [];
    return current.includes(optionId)
      ? current.filter((item) => item !== optionId)
      : [...current, optionId];
  };

  return (
    <Popover
      open
      onOpenChange={(next) => {
        if (!next) session.dispatch({ type: "cancel" });
      }}
    >
      {/* 锚点按单元格在视口里的位置摆一个零高元素：Radix 据此决定方向与对齐。 */}
      <PopoverAnchor asChild>
        <span
          aria-hidden="true"
          className="pointer-events-none fixed"
          style={{ left: anchor.left, top: anchor.bottom, width: anchor.width, height: 0 }}
        />
      </PopoverAnchor>
      <PopoverContent
        align="start"
        sideOffset={2}
        className="w-56 gap-1 p-1"
        // 点开菜单不该把焦点从网格上抢走：键盘上下键仍由网格处理，Tab 才进菜单。
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <p className="px-2 py-1 text-xs text-tertiary-foreground">{field.name}</p>
        {readonly ? (
          <p className="px-2 pb-1 text-xs text-muted-foreground">{snapshot.error}</p>
        ) : (
          <>
            <fieldset className="flex flex-col">
              <legend className="sr-only">{field.name}</legend>
              {field.options.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={selected(option.id)}
                  disabled={pending}
                  onClick={() => session.dispatch({ type: "input", raw: nextDraft(option.id) })}
                  className={cn(
                    "flex items-center gap-2 rounded-sm px-2 py-1 text-left text-sm text-foreground transition-colors duration-fast hover:bg-surface-hover active:bg-surface-pressed disabled:opacity-50",
                    selected(option.id) && "bg-primary-soft text-primary",
                  )}
                >
                  <span className="flex size-4 shrink-0 items-center justify-center">
                    {selected(option.id) ? (
                      <CheckIcon aria-hidden="true" className="size-3.5" />
                    ) : null}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{option.name}</span>
                </button>
              ))}
            </fieldset>
            {hasValue ? (
              <button
                type="button"
                disabled={pending}
                onClick={() => session.dispatch({ type: "input", raw: multi ? [] : "" })}
                className="rounded-sm px-2 py-1 text-left text-xs text-tertiary-foreground transition-colors duration-fast hover:bg-surface-hover hover:text-foreground active:bg-surface-pressed disabled:opacity-50"
              >
                清除
              </button>
            ) : null}
          </>
        )}
        {snapshot.error === null || readonly ? null : (
          <p role="alert" className="px-2 py-1 text-xs text-destructive">
            {snapshot.error}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
