import { useState } from "react";

import { AppButton } from "@/components/common/AppButton";
import { writeAccess } from "@/grid/access";
import { draftTextOf, FieldValueRejected, fieldRegistry } from "@/grid/fields/registry";
import { formatRawCell } from "@/grid/format";
import type { CellCommitResult, CellViewField, CellViewRecord } from "@/grid/types";

import { BottomSheet } from "@/features/records/BottomSheet";

/**
 * 提交出口的形状与网格同一条接缝（CellCommitResult）：被拒时弹层要能留在原地显示原因。
 * 返回 void 表示调用方不回报结果（旧的调用方），此时按成功处理、关闭弹层。
 */
export type CellSheetSubmit = (
  value: unknown,
) => void | CellCommitResult | Promise<void | CellCommitResult>;

export interface CellSheetProps {
  field: CellViewField;
  record: CellViewRecord;
  /** 打开前的焦点落点（触屏点按没有可聚焦锚点时为 null）。 */
  returnFocusTo?: HTMLElement | null;
  onClose: () => void;
  /** 提交的是注册表归一化后的原始值；归一化与控件形态都由字段注册表决定。 */
  onSubmit: CellSheetSubmit;
}

/**
 * 草稿的初始值按控件的词汇表给：选项清单用选项 ID（单选字符串、多选数组），
 * 复选框用布尔，其余用注册表的草稿投影（单选/多选回填名称，日期/数字回填原值）。
 */
function initialDraft(field: CellViewField, value: unknown): unknown {
  switch (fieldRegistry.get(field.type).editControl) {
    case "multi_option":
      return Array.isArray(value)
        ? value.filter((item): item is string => typeof item === "string")
        : [];
    case "single_option":
      return typeof value === "string" ? value : "";
    case "checkbox":
      return value === true;
    default:
      return draftTextOf(field, value);
  }
}

/**
 * 窄屏单元格弹层：编辑与详情共用同一个容器，只读原因直接写在容器里，不依赖 hover
 * （docs/adr/0008、票 ui-foundation-10）。
 * 票 m2-frontend-03：控件按注册表分派（选项清单 / 复选框 / 文本类），提交前统一 normalize；
 * 被服务端拒绝时弹层不关、草稿不丢，原因留在弹层里等用户改。
 */
export function CellSheet({
  field,
  record,
  returnFocusTo = null,
  onClose,
  onSubmit,
}: CellSheetProps) {
  const [draft, setDraft] = useState<unknown>(() =>
    initialDraft(field, record.values[field.id] ?? null),
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const access = writeAccess(record, field);
  const registration = fieldRegistry.get(field.type);
  const control = registration.editControl ?? "text";
  const valueLabel = field.name + " 值";

  const changeDraft = (next: unknown) => {
    setDraft(next);
    // 改过之后旧原因就不再指向用户看到的草稿了。
    setError(null);
  };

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

  const submit = async () => {
    let value: unknown;
    try {
      value = registration.normalize(draft, field);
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
      const outcome = await onSubmit(value);
      if (outcome !== undefined && !outcome.ok) {
        // 422 的逐字段原因比整条原因更具体：先说这一格的问题。
        const fieldError = outcome.fieldErrors?.find((failure) => failure.fieldId === field.id);
        setError(fieldError?.message ?? outcome.reason);
        return;
      }
      onClose();
    } catch (failure) {
      // 传输层直接抛出时也要留在弹层里：草稿是用户的输入，不能因为一次失败就丢掉。
      setError(
        failure instanceof Error && failure.message !== "" ? failure.message : "提交失败：未知原因",
      );
    } finally {
      setPending(false);
    }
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
        if (!next) onClose();
      }}
      title={field.name}
      returnFocusTo={returnFocusTo}
    >
      {access.writable ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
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
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-foreground">
            {registration.toText(record.values[field.id] ?? null, field)}
          </p>
          <p className="text-sm text-muted-foreground">{access.reason}</p>
        </div>
      )}
    </BottomSheet>
  );
}
