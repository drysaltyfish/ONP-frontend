import type { KeyboardEvent, Ref } from "react";

import type { FieldInlineControl } from "./fields/registry";
import type { CellViewField } from "./types";

/**
 * 行内编辑器：控件形状由注册表声明（FieldEditControl），这里只把它翻成 DOM 并接键盘契约。
 * 草稿归调用方（网格的编辑会话），本组件不持有状态，因此提交与取消都必须显式回调。
 * 复选框与文本类的差别只在「切换即提交」：一次切换就是一次完整的提交意图。
 */
export interface CellEditorProps {
  field: CellViewField;
  control: FieldInlineControl;
  draft: string;
  disabled: boolean;
  inputRef: Ref<HTMLInputElement>;
  onChange: (draft: string) => void;
  onCommit: (draft: string) => void;
  onCancel: () => void;
}

export function CellEditor({
  field,
  control,
  draft,
  disabled,
  inputRef,
  onChange,
  onCommit,
  onCancel,
}: CellEditorProps) {
  const label = field.name + " 编辑";

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      onCommit(draft);
    }
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
    }
  };

  if (control === "checkbox") {
    return (
      <input
        ref={inputRef}
        type="checkbox"
        aria-label={label}
        className="size-4"
        disabled={disabled}
        checked={draft === "true"}
        onChange={(event) => {
          const next = String(event.target.checked);
          onChange(next);
          onCommit(next);
        }}
        onKeyDown={handleKeyDown}
      />
    );
  }

  return (
    <input
      ref={inputRef}
      type={control}
      aria-label={label}
      // 行内编辑器与单元格同高同底色：编辑态只多一圈蓝色描边，不改变格子的大小与位置。
      className="h-full w-full bg-surface px-1 text-cell text-foreground outline-none focus-visible:ring-2 focus-visible:ring-grid-selected focus-visible:ring-inset"
      disabled={disabled}
      value={draft}
      onChange={(event) => onChange(event.target.value)}
      onBlur={() => onCommit(draft)}
      onKeyDown={handleKeyDown}
    />
  );
}
