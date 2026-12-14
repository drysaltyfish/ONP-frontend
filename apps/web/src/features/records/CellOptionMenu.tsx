import { CheckIcon } from "lucide-react";
import { useState } from "react";

import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import type { CellSheetSubmit } from "@/features/records/CellSheet";
import { writeAccess } from "@/grid/access";
import { FieldValueRejected, fieldRegistry } from "@/grid/fields/registry";
import type { CellViewField, CellViewRecord } from "@/grid/types";
import { cn } from "@/lib/cn";

export interface CellOptionMenuProps {
  field: CellViewField;
  record: CellViewRecord;
  /** 单元格在视口里的位置：下拉贴着这一格出现（没有锚点时调用方退回底部弹层）。 */
  anchor: DOMRect;
  onClose: () => void;
  onSubmit: CellSheetSubmit;
}

/**
 * 桌面态的选项下拉：贴在单元格下方，选一项就地写回（票 ui-improve 体验修复）。
 * 窄屏仍走 CellSheet 的底部弹层——那是窄屏的第一编辑形态，没有第二个出口。
 * 单选点一次即关闭；多选逐项切换、每次改动都写回，菜单留着让人接着点。
 */
export function CellOptionMenu({ field, record, anchor, onClose, onSubmit }: CellOptionMenuProps) {
  const registration = fieldRegistry.get(field.type);
  const control = registration.editControl ?? "text";
  const multi = control === "multi_option";
  const access = writeAccess(record, field);
  const initial = record.values[field.id] ?? null;
  const [value, setValue] = useState<unknown>(() =>
    multi
      ? Array.isArray(initial)
        ? initial.filter((item): item is string => typeof item === "string")
        : []
      : typeof initial === "string"
        ? initial
        : "",
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const selected = (optionId: string): boolean =>
    multi ? Array.isArray(value) && value.includes(optionId) : value === optionId;
  const hasValue = multi ? Array.isArray(value) && value.length > 0 : value !== "";

  /** 一次点击的下一次草稿：单选换成这一项，多选加/去这一项。 */
  const nextDraft = (optionId: string): unknown => {
    if (!multi) return optionId;
    const current = Array.isArray(value) ? value : [];
    return current.includes(optionId)
      ? current.filter((item) => item !== optionId)
      : [...current, optionId];
  };

  const commit = async (draft: unknown) => {
    let normalized: unknown;
    try {
      normalized = registration.normalize(draft, field);
    } catch (rejection) {
      if (rejection instanceof FieldValueRejected) {
        setError(rejection.message);
        return;
      }
      throw rejection;
    }
    setError(null);
    setPending(true);
    try {
      const outcome = await onSubmit(normalized);
      if (outcome !== undefined && !outcome.ok) {
        const fieldError = outcome.fieldErrors?.find((failure) => failure.fieldId === field.id);
        setError(fieldError?.message ?? outcome.reason);
        return;
      }
      // 单选选完就结束；多选留着，用户可能还要再加一个。
      if (!multi) onClose();
    } catch (failure) {
      setError(failure instanceof Error && failure.message !== "" ? failure.message : "提交失败");
    } finally {
      setPending(false);
    }
  };

  const pick = (optionId: string) => {
    const draft = nextDraft(optionId);
    setValue(draft);
    void commit(draft);
  };

  return (
    <Popover
      open
      onOpenChange={(next) => {
        if (!next) onClose();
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
        {access.writable ? null : (
          <p className="px-2 pb-1 text-xs text-muted-foreground">{access.reason}</p>
        )}
        <fieldset className="flex flex-col">
          <legend className="sr-only">{field.name}</legend>
          {field.options.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={selected(option.id)}
              disabled={pending || !access.writable}
              onClick={() => pick(option.id)}
              className={cn(
                "flex items-center gap-2 rounded-sm px-2 py-1 text-left text-sm text-foreground transition-colors duration-fast hover:bg-surface-hover active:bg-surface-pressed disabled:opacity-50",
                selected(option.id) && "bg-primary-soft text-primary",
              )}
            >
              <span className="flex size-4 shrink-0 items-center justify-center">
                {selected(option.id) ? <CheckIcon aria-hidden="true" className="size-3.5" /> : null}
              </span>
              <span className="min-w-0 flex-1 truncate">{option.name}</span>
            </button>
          ))}
        </fieldset>
        {hasValue && access.writable ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              const draft = multi ? [] : "";
              setValue(draft);
              void commit(draft);
            }}
            className="rounded-sm px-2 py-1 text-left text-xs text-tertiary-foreground transition-colors duration-fast hover:bg-surface-hover hover:text-foreground active:bg-surface-pressed disabled:opacity-50"
          >
            清除
          </button>
        ) : null}
        {error === null ? null : (
          <p role="alert" className="px-2 py-1 text-xs text-destructive">
            {error}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
