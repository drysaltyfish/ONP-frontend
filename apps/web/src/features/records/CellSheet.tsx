import { useSyncExternalStore } from "react";

import { AppButton } from "@/components/common/AppButton";
import type { EditSession } from "@/grid/editSession";
import { fieldRegistry } from "@/grid/fields/registry";
import { formatRawCell } from "@/grid/format";
import type { CellViewField, CellViewRecord } from "@/grid/types";

import { BottomSheet } from "@/features/records/BottomSheet";

export interface CellSheetProps {
  field: CellViewField;
  record: CellViewRecord;
  /** 浮层编辑会话；草稿、提交与只读由会话持有，关闭由快照变回 idle 驱动。 */
  session: EditSession;
}

/**
 * 窄屏单元格弹层：控件按注册表分派，只改会话草稿，保存时统一提交。
 * 被拒或异常时弹层不关、草稿不丢，原因来自会话快照。
 */
export function CellSheet({ field, record, session }: CellSheetProps) {
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const registration = fieldRegistry.get(field.type);
  const control = registration.editControl ?? "text";
  const valueLabel = field.name + " 值";
  if (snapshot.phase === "idle") return null;

  const draft = snapshot.draft;
  const error = snapshot.error;
  const pending = snapshot.phase === "submitting";
  const readonly = snapshot.phase === "readonly";

  const changeDraft = (next: unknown) => session.dispatch({ type: "input", raw: next });
  const selectOption = (optionId: string) => {
    if (control === "single_option") {
      changeDraft(optionId);
      return;
    }
    const current = Array.isArray(draft)
      ? draft.filter((item): item is string => typeof item === "string")
      : [];
    changeDraft(
      current.includes(optionId)
        ? current.filter((item) => item !== optionId)
        : [...current, optionId],
    );
  };

  const optionList =
    control === "single_option" || control === "multi_option" ? (
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">{field.name}</legend>
        {field.options.map((option) => (
          <label key={option.id} className="flex items-center gap-2 text-sm text-foreground">
            <input
              type={control === "multi_option" ? "checkbox" : "radio"}
              name={field.id}
              aria-label={option.name}
              checked={
                control === "multi_option"
                  ? Array.isArray(draft) && draft.includes(option.id)
                  : draft === option.id
              }
              onChange={() => selectOption(option.id)}
            />
            {option.name}
          </label>
        ))}
      </fieldset>
    ) : null;

  return (
    <BottomSheet
      open
      onOpenChange={(next) => {
        if (!next) session.dispatch({ type: "cancel" });
      }}
      title={field.name}
    >
      {readonly ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-foreground">
            {registration.toText(record.values[field.id] ?? null, field)}
          </p>
          <p className="text-sm text-muted-foreground">{error}</p>
        </div>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            session.dispatch({ type: "submit", trigger: "save" });
          }}
        >
          {optionList}
          {control === "checkbox" ? (
            <label className="flex items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                aria-label={valueLabel}
                checked={draft === true}
                onChange={(event) => changeDraft(event.target.checked)}
              />
              {draft === true ? "是" : "否"}
            </label>
          ) : optionList === null ? (
            <input
              type={control}
              aria-label={valueLabel}
              className="w-full rounded-md border border-border bg-surface px-2 py-1 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              value={typeof draft === "string" ? draft : formatRawCell(draft)}
              onChange={(event) => changeDraft(event.target.value)}
            />
          ) : null}
          {error === null ? null : (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end">
            <AppButton type="submit" size="sm" disabled={pending}>
              保存
            </AppButton>
          </div>
        </form>
      )}
    </BottomSheet>
  );
}
