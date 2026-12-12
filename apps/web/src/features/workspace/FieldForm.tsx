import { useId, useState, type FormEvent } from "react";
import { XIcon } from "lucide-react";

import { Notice } from "@/components/common/Notice";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  conversionTargets,
  CREATABLE_FIELD_TYPE_NAMES,
  draftFromField,
  emptyFieldDraft,
  FIELD_TYPE_LABELS,
  MAX_PRECISION,
  MIN_PRECISION,
  primaryFieldTypes,
  validateFieldDraft,
  type FieldDraft,
  type FieldErrorCopy,
  type FieldTypeName,
} from "@/features/workspace/fieldRules";
import { fieldRegistry } from "@/grid/fields/registry";
import type { Field } from "@/lib/contract";

// 输入框与下拉没有生成物可用（components/ui 只生成了 label / button 等），
// 这里与建表弹层一样用 token 类写原生控件，避免手改生成目录（约定第 2、10 条）。
const controlClass =
  "h-9 w-full rounded-md border border-border bg-surface px-3 text-sm text-foreground outline-none transition-colors duration-fast focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

/**
 * 类型下拉的范围：新建时是全部可建类型；编辑时是「当前类型 + 后端白名单里的转换目标」。
 * 主字段另受主字段白名单约束——把主字段转成单选会被后端 409 field.type_mismatch。
 */
function typeChoicesFor(current: Field | null): readonly FieldTypeName[] {
  if (current === null) return CREATABLE_FIELD_TYPE_NAMES;
  if (current.is_primary === true) return primaryFieldTypes();
  const type = current.type ?? "text";
  return [type, ...conversionTargets(type)];
}

/** 数字精度下拉：只有提高才有意义，编辑时从当前精度起，降低会被后端拒绝。 */
function precisionChoices(from: number): number[] {
  const start = Math.min(Math.max(from, MIN_PRECISION), MAX_PRECISION);
  return Array.from({ length: MAX_PRECISION - start + 1 }, (_, index) => start + index);
}

export interface FieldFormProps {
  /** 编辑时给当前字段；新建为 null。系统字段不进入这个表单。 */
  field: Field | null;
  /** 返回 null 表示已提交（由外层收起表单），否则返回可读原因。 */
  onSubmit: (draft: FieldDraft) => Promise<FieldErrorCopy | null>;
  onCancel: () => void;
}

/**
 * 字段表单本体（票 m2-frontend-10）：名称、类型、必填 / 唯一、选项、精度与日期格式。
 * 选项只对单选 / 多选出现，属性只对数字 / 日期出现——表单按类型给字段，
 * 不把后端不认识的属性提交上去（那会 422 validation.invalid）。
 * 弹层外壳在 FieldDialog；字段管理面板把它嵌进自己的正文，避免叠加两层模态。
 */
export function FieldForm({ field: current, onSubmit, onCancel }: FieldFormProps) {
  const [draft, setDraft] = useState<FieldDraft>(() =>
    current === null ? emptyFieldDraft() : draftFromField(current),
  );
  const [error, setError] = useState<FieldErrorCopy | null>(null);
  const [pending, setPending] = useState(false);
  const baseId = useId();

  const nameId = baseId + "-name";
  const typeId = baseId + "-type";
  const requiredId = baseId + "-required";
  const uniqueId = baseId + "-unique";
  const precisionId = baseId + "-precision";
  const formatId = baseId + "-format";

  // 表单按类型给字段：必填 / 唯一 / 选项 / 属性块都由注册表的 form 声明，这里不 switch 类型。
  const form = fieldRegistry.get(draft.type).form;
  const showsOptions = form.options;

  const patch = (next: Partial<FieldDraft>) => setDraft((value) => ({ ...value, ...next }));

  const handleTypeChange = (type: FieldTypeName) => {
    // 换类型时丢掉新类型不接受的标记：复选框不能唯一、自动编号不能必填，留着会被后端拒绝。
    const nextForm = fieldRegistry.get(type).form;
    setDraft((value) => ({
      ...value,
      type,
      required: nextForm.required ? value.required : false,
      unique: nextForm.unique ? value.unique : false,
    }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const invalid = validateFieldDraft(draft, current);
    if (invalid !== null) {
      setError({ title: invalid, detail: null });
      return;
    }
    setPending(true);
    setError(null);
    const failure = await onSubmit({
      ...draft,
      name: draft.name.trim(),
      options: draft.options.map((option) => ({ ...option, name: option.name.trim() })),
    });
    setPending(false);
    if (failure !== null) setError(failure);
  };

  const addOption = () =>
    setDraft((value) => ({ ...value, options: [...value.options, { id: null, name: "" }] }));

  const removeOption = (index: number) =>
    setDraft((value) => ({
      ...value,
      options: value.options.filter((_, position) => position !== index),
    }));

  const renameOption = (index: number, name: string) =>
    setDraft((value) => ({
      ...value,
      options: value.options.map((option, position) =>
        position === index ? { ...option, name } : option,
      ),
    }));

  return (
    <form className="flex flex-col gap-4" noValidate onSubmit={handleSubmit}>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={nameId}>名称</Label>
        <input
          id={nameId}
          name="name"
          value={draft.name}
          autoComplete="off"
          onChange={(event) => patch({ name: event.target.value })}
          className={controlClass}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={typeId}>类型</Label>
        <select
          id={typeId}
          value={draft.type}
          onChange={(event) => handleTypeChange(event.target.value as FieldTypeName)}
          className={controlClass}
        >
          {typeChoicesFor(current).map((type) => (
            <option key={type} value={type}>
              {FIELD_TYPE_LABELS[type]}
            </option>
          ))}
        </select>
      </div>

      <div className="flex items-center gap-6">
        <div className="flex items-center gap-2">
          <input
            id={requiredId}
            type="checkbox"
            checked={draft.required}
            disabled={!form.required}
            onChange={(event) => patch({ required: event.target.checked })}
            className="size-4 accent-primary"
          />
          <Label htmlFor={requiredId}>必填</Label>
        </div>
        <div className="flex items-center gap-2">
          <input
            id={uniqueId}
            type="checkbox"
            checked={draft.unique}
            disabled={!form.unique || current?.is_primary === true}
            onChange={(event) => patch({ unique: event.target.checked })}
            className="size-4 accent-primary"
          />
          <Label htmlFor={uniqueId}>唯一</Label>
        </div>
      </div>

      {form.properties.includes("precision") ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={precisionId}>精度</Label>
          <select
            id={precisionId}
            value={String(draft.precision)}
            onChange={(event) => patch({ precision: Number(event.target.value) })}
            className={controlClass}
          >
            {precisionChoices(draft.precision).map((value) => (
              <option key={value} value={String(value)}>
                {String(value)}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {form.properties.includes("date_format") ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={formatId}>日期格式</Label>
          <select
            id={formatId}
            value={draft.dateFormat}
            onChange={(event) =>
              patch({ dateFormat: event.target.value === "datetime" ? "datetime" : "date" })
            }
            className={controlClass}
          >
            {current?.property?.["format"] === "datetime" ? null : (
              <option value="date">日期</option>
            )}
            <option value="datetime">日期时间</option>
          </select>
        </div>
      ) : null}

      {showsOptions ? (
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium text-foreground">选项</span>
          {draft.options.map((option, index) => {
            const optionId = baseId + "-option-" + index;
            return (
              <fieldset
                key={option.id ?? "new-" + index}
                aria-label={"选项 " + (index + 1)}
                className="flex items-end gap-2 border-0 p-0"
              >
                <div className="flex flex-1 flex-col gap-1.5">
                  <Label htmlFor={optionId}>选项名</Label>
                  <input
                    id={optionId}
                    value={option.name}
                    autoComplete="off"
                    onChange={(event) => renameOption(index, event.target.value)}
                    className={controlClass}
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={"删除选项 " + (index + 1)}
                  onClick={() => removeOption(index)}
                >
                  <XIcon aria-hidden="true" />
                </Button>
              </fieldset>
            );
          })}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            onClick={addOption}
          >
            添加选项
          </Button>
        </div>
      ) : null}

      {error === null ? null : (
        <Notice tone="destructive" title={error.title}>
          {error.detail === undefined || error.detail === null ? undefined : error.detail}
        </Notice>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          取消
        </Button>
        <Button type="submit" disabled={pending}>
          保存
        </Button>
      </div>
    </form>
  );
}
