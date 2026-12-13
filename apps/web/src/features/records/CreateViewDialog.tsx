import { useId, useState, type FormEvent } from "react";

import { AppDialogContent } from "@/components/common/AppDialogContent";
import { Notice } from "@/components/common/Notice";
import { CONTROL_CLASS } from "@/components/common/controlClass";
import { Button } from "@/components/ui/button";
import { Dialog, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  candidateFieldsOf,
  configFieldErrorOf,
  validateViewConfig,
  type ViewConfigDraft,
  type ViewConfigFieldKey,
  type ViewTypeRegistration,
} from "@/features/records/viewTypes";
import type { ApiError } from "@/lib/api";
import type { Field, ViewCreateRequest } from "@/lib/contract";

export interface CreateViewDialogProps {
  /** 可创建的类型：ViewBar 传注册表里 implemented 的那几条（票 13–15 逐张打开）。 */
  types: readonly ViewTypeRegistration[];
  /** 预填名称：后端要求表内名称唯一，调用方给一个没被占用的名字。 */
  defaultName: string;
  /** 表级字段列表：分组与日期配置的候选从这里按类型过滤。 */
  fields: readonly Field[];
  onClose: () => void;
  /** 提交创建请求；成功返回 null（由调用方切到新视图），失败返回完整原因（含 422 的 details）。 */
  onSubmit: (body: ViewCreateRequest) => Promise<ApiError | null>;
}

/** 配置草稿里的当前值：分组是单元素数组，其余是字段 id。 */
function configValueOf(config: ViewConfigDraft, key: ViewConfigFieldKey): string {
  if (key === "group") return config.group?.[0] ?? "";
  return config[key] ?? "";
}

/** 表单控件的选择结果写回草稿：清空分组写成空数组，提交前仍由本地校验拦下。 */
function withConfigValue(
  config: ViewConfigDraft,
  key: ViewConfigFieldKey,
  value: string,
): ViewConfigDraft {
  switch (key) {
    case "group":
      return { ...config, group: value === "" ? [] : [value] };
    case "date_field":
      return { ...config, date_field: value };
    case "start_field":
      return { ...config, start_field: value };
    case "end_field":
      return { ...config, end_field: value };
  }
}

/**
 * 新建视图（票 m2-frontend-12）：名称 + 类型 + 类型专属配置。
 * 类型只列调用方给的可创建类型（当前是渲染器已就位的表格 / 看板 / 日历 / 甘特）；配置项由注册表声明，表单不按类型硬分支。
 * 失败留在弹层：422 的 details.fields[0].field 落到对应配置项，认不出的原因给整条提示。
 */
export function CreateViewDialog({
  types,
  defaultName,
  fields,
  onClose,
  onSubmit,
}: CreateViewDialogProps) {
  const first = types[0];
  const [name, setName] = useState(defaultName);
  const [type, setType] = useState(first?.type ?? "grid");
  const [config, setConfig] = useState<ViewConfigDraft>(() => first?.defaultConfig() ?? {});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const idBase = useId();

  // 没有可创建的类型时不渲染表单：通常是注册表里一个 implemented 都没有（正常不会发生）。
  if (first === undefined) return null;
  const active = types.find((registration) => registration.type === type) ?? first;
  const localErrors = validateViewConfig(active.type, config);
  const canSubmit = !pending && name.trim() !== "" && localErrors.length === 0;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) return;
    setPending(true);
    setFieldErrors({});
    setGeneralError(null);
    const failure = await onSubmit(active.createBody(name.trim(), config));
    setPending(false);
    if (failure === null) {
      onClose();
      return;
    }
    const mapped = configFieldErrorOf(failure.details);
    if (mapped === null) setGeneralError(failure.message);
    else setFieldErrors({ [mapped.key]: mapped.message });
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <AppDialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>新建视图</DialogTitle>
        </DialogHeader>
        <form className="flex flex-col gap-4" noValidate onSubmit={handleSubmit}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={idBase + "-name"}>名称</Label>
            <input
              id={idBase + "-name"}
              name="name"
              value={name}
              autoComplete="off"
              onChange={(event) => setName(event.target.value)}
              className={CONTROL_CLASS}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={idBase + "-type"}>类型</Label>
            <select
              id={idBase + "-type"}
              value={active.type}
              disabled={pending}
              onChange={(event) => {
                const next = types.find((registration) => registration.type === event.target.value);
                if (next === undefined) return;
                setType(next.type);
                setConfig(next.defaultConfig());
                setFieldErrors({});
                setGeneralError(null);
              }}
              className={CONTROL_CLASS}
            >
              {types.map((registration) => (
                <option key={registration.type} value={registration.type}>
                  {registration.label}
                </option>
              ))}
            </select>
          </div>

          {active.configFields.map((spec) => {
            const value = configValueOf(config, spec.key);
            const error = fieldErrors[spec.key];
            const inputId = idBase + "-" + spec.key;
            const errorId = inputId + "-error";
            const candidates = candidateFieldsOf(spec.candidates, fields).filter(
              (candidate) =>
                spec.distinctFrom === undefined ||
                candidate.id !== configValueOf(config, spec.distinctFrom),
            );
            return (
              <div key={spec.key} className="flex flex-col gap-1">
                <Label htmlFor={inputId}>{spec.label}</Label>
                <select
                  id={inputId}
                  value={value}
                  disabled={pending}
                  aria-invalid={error !== undefined}
                  aria-describedby={error === undefined ? undefined : errorId}
                  onChange={(event) =>
                    setConfig(withConfigValue(config, spec.key, event.target.value))
                  }
                  className={CONTROL_CLASS}
                >
                  <option value="">未选择</option>
                  {candidates.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.name}
                    </option>
                  ))}
                </select>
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
            <Button type="button" variant="outline" onClick={onClose}>
              取消
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              创建
            </Button>
          </DialogFooter>
        </form>
      </AppDialogContent>
    </Dialog>
  );
}
