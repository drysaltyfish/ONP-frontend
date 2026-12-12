import { useId, useState, type FormEvent } from "react";

import { AppDialogContent } from "@/components/common/AppDialogContent";
import { Notice } from "@/components/common/Notice";
import { Button } from "@/components/ui/button";
import { Dialog, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  buildCreateRecordValues,
  type CreateRecordField,
} from "@/features/records/createRecordForm";
import { fieldRegistry } from "@/grid/fields/registry";
import type { CreateRecordResult } from "@/hooks/useRecordMutations";

// 输入框与下拉没有生成物可用（components/ui 只生成了 label / button 等），
// 这里用 token 类写原生控件，与建应用/建表的弹层保持一致（约定第 2、10 条）。
const controlClass =
  "h-9 w-full rounded-md border border-border bg-surface px-3 text-sm text-foreground outline-none transition-colors duration-fast focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

/** 逐字段原因的数据形状：422 的 details.fields[] 与本地主字段校验共用。 */
type FieldErrors = Readonly<Record<string, string>>;

export interface CreateRecordDialogProps {
  open: boolean;
  /** 表单字段：只含可写字段，顺序与声明一致（features/records/createRecordForm.ts）。 */
  fields: readonly CreateRecordField[];
  onOpenChange: (open: boolean) => void;
  /** 提交归一化后的值；成功由弹层自己关闭，失败留在原地显示原因。 */
  onSubmit: (values: Record<string, unknown>) => Promise<CreateRecordResult>;
}

/** 草稿的初始值：复选框是布尔，多选是数组，其余是文本类输入的空串。 */
function initialDrafts(fields: readonly CreateRecordField[]): Record<string, unknown> {
  const drafts: Record<string, unknown> = {};
  for (const field of fields) {
    const control = fieldRegistry.get(field.type).editControl ?? "text";
    if (control === "checkbox") drafts[field.id] = false;
    else if (control === "multi_option") drafts[field.id] = [];
    else drafts[field.id] = "";
  }
  return drafts;
}

/**
 * 失败结果的文案：先给整体原因，再把逐字段原因落回输入框。
 * 冲突与限流都留在表单里可重试；403 已经把整表切成只读，原因照服务端原文显示。
 */
function failureCopy(result: Extract<CreateRecordResult, { ok: false }>): {
  general: string | null;
  fieldErrors: FieldErrors;
} {
  const fieldErrors: Record<string, string> = {};
  for (const failure of result.fieldErrors ?? []) fieldErrors[failure.fieldId] = failure.message;
  switch (result.kind) {
    case "invalid":
      return { general: result.reason, fieldErrors };
    case "conflict":
      return {
        general: "记录冲突：" + result.reason + "，已重新载入当前页",
        fieldErrors,
      };
    case "rate_limited":
      return {
        general: "请求过于频繁：" + result.reason + "，请稍后重试",
        fieldErrors,
      };
    case "forbidden":
      return {
        general: "新建被拒绝：" + result.reason + "，本表已转为只读",
        fieldErrors,
      };
    default:
      return { general: "新建失败：" + result.reason + "，请稍后重试", fieldErrors };
  }
}

/** 每种字段类型的输入控件：形状由注册表声明，弹层只负责画出来。 */
function fieldControl(
  field: CreateRecordField,
  draft: unknown,
  invalid: boolean,
  describedBy: string | undefined,
  onChange: (value: unknown) => void,
  inputId: string,
) {
  const control = fieldRegistry.get(field.type).editControl ?? "text";
  if (control === "checkbox") {
    return (
      <label className="flex items-center gap-2 text-sm text-foreground">
        <input
          id={inputId}
          type="checkbox"
          checked={draft === true}
          aria-required={field.primary || undefined}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.checked)}
        />
        {field.name}
      </label>
    );
  }
  if (control === "multi_option") {
    const selected = Array.isArray(draft) ? draft : [];
    return (
      <fieldset className="flex flex-col gap-1.5" aria-describedby={describedBy}>
        <legend className="text-sm font-medium text-foreground">{field.name}</legend>
        <div className="flex flex-wrap gap-3">
          {field.options.map((option) => (
            <label key={option.id} className="flex items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                aria-label={option.name}
                checked={selected.includes(option.id)}
                onChange={(event) =>
                  onChange(
                    event.target.checked
                      ? [...selected.filter((item) => item !== option.id), option.id]
                      : selected.filter((item) => item !== option.id),
                  )
                }
              />
              {option.name}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={inputId}>{field.name}</Label>
      {control === "single_option" ? (
        <select
          id={inputId}
          value={typeof draft === "string" ? draft : ""}
          aria-invalid={invalid}
          aria-required={field.primary || undefined}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
          className={controlClass}
        >
          <option value="">未选择</option>
          {field.options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={inputId}
          type={control}
          value={typeof draft === "string" ? draft : ""}
          autoComplete="off"
          aria-invalid={invalid}
          aria-required={field.primary || undefined}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
          className={controlClass}
        />
      )}
    </div>
  );
}

/**
 * 新建记录表单（票 m2-frontend-04）：只列可写字段，主字段必填先在前端拦一次，
 * 服务端 422 的 details.fields[] 落到对应输入下。失败不关闭、草稿不丢。
 */
export function CreateRecordDialog({
  open,
  fields,
  onOpenChange,
  onSubmit,
}: CreateRecordDialogProps) {
  const [drafts, setDrafts] = useState<Record<string, unknown>>(() => initialDrafts(fields));
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const idBase = useId();

  // 收起时清空草稿与错误（从触发收起的事件里做，不在 effect 里同步状态）：
  // 下次打开是一张干净的表单，不带着上一次的草稿与原因。
  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setDrafts(initialDrafts(fields));
      setFieldErrors({});
      setGeneralError(null);
      setPending(false);
    }
    onOpenChange(next);
  };

  const setDraft = (fieldId: string, value: unknown) => {
    setDrafts((current) => ({ ...current, [fieldId]: value }));
    // 改过之后旧原因就不再指向用户看到的草稿了。
    setFieldErrors((current) => {
      if (!(fieldId in current)) return current;
      const next = { ...current };
      delete next[fieldId];
      return next;
    });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const built = buildCreateRecordValues(fields, drafts);
    if (!built.ok) {
      setFieldErrors({ [built.fieldId]: built.message });
      setGeneralError(null);
      return;
    }
    setPending(true);
    setFieldErrors({});
    setGeneralError(null);
    try {
      const result = await onSubmit(built.values);
      if (result.ok) {
        handleOpenChange(false);
        return;
      }
      const copy = failureCopy(result);
      setFieldErrors(copy.fieldErrors);
      setGeneralError(copy.general);
    } catch (failure) {
      setGeneralError(
        failure instanceof Error && failure.message !== "" ? failure.message : "提交失败：未知原因",
      );
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <AppDialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>新建记录</DialogTitle>
        </DialogHeader>
        <form className="flex flex-col gap-4" noValidate onSubmit={handleSubmit}>
          {fields.map((field) => {
            const inputId = idBase + "-" + field.id;
            const errorId = inputId + "-error";
            const error = fieldErrors[field.id];
            return (
              <div key={field.id} className="flex flex-col gap-1">
                {fieldControl(
                  field,
                  drafts[field.id] ?? null,
                  error !== undefined,
                  error === undefined ? undefined : errorId,
                  (value) => setDraft(field.id, value),
                  inputId,
                )}
                {error === undefined ? null : (
                  <p id={errorId} role="alert" className="text-sm text-destructive">
                    {error}
                  </p>
                )}
              </div>
            );
          })}
          {generalError === null ? null : <Notice tone="destructive" title={generalError} />}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
              取消
            </Button>
            <Button type="submit" disabled={pending}>
              创建
            </Button>
          </DialogFooter>
        </form>
      </AppDialogContent>
    </Dialog>
  );
}
