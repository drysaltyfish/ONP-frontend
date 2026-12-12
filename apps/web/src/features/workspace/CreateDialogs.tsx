import { useId, useState, type FormEvent, type ReactNode } from "react";
import { XIcon } from "lucide-react";

import { AppDialogContent } from "@/components/common/AppDialogContent";
import { Notice } from "@/components/common/Notice";
import { Button } from "@/components/ui/button";
import { Dialog, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  CREATABLE_FIELD_TYPES,
  parseOptionNames,
  validateInitialFields,
  validateName,
  type CreatableFieldType,
  type CreateErrorCopy,
} from "@/features/workspace/createForm";

// 输入框与下拉都没有生成物可用（components/ui 只生成了 label / button 等），
// 这里用 token 类写原生控件，避免手改生成目录（约定第 2、10 条）。
const controlClass =
  "h-9 w-full rounded-md border border-border bg-surface px-3 text-sm text-foreground outline-none transition-colors duration-fast focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

interface CreateDialogShellProps {
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  error: CreateErrorCopy | null;
  pending: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  children: ReactNode;
}

/**
 * 两个新建弹层的共用外壳：标题、错误说明与「取消 / 创建」。
 * 错误常驻在表单里而不是 Toast——失败后表单不关闭，用户要照着原因改。
 */
function CreateDialogShell({
  title,
  open,
  onOpenChange,
  error,
  pending,
  onSubmit,
  children,
}: CreateDialogShellProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <AppDialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form className="flex flex-col gap-4" noValidate onSubmit={onSubmit}>
          {children}
          {error === null ? null : (
            <Notice tone="destructive" title={error.title}>
              {error.detail === null ? undefined : error.detail}
            </Notice>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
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

export interface CreateAppDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 返回 null 表示已创建（由页面关闭弹层并跳转），否则返回可读的失败原因。 */
  onSubmit: (name: string) => Promise<CreateErrorCopy | null>;
}

/** 新建应用：后端会一次性建好默认表与系统字段，所以这一格只要名称。 */
export function CreateAppDialog({ open, onOpenChange, onSubmit }: CreateAppDialogProps) {
  const [name, setName] = useState("");
  const [error, setError] = useState<CreateErrorCopy | null>(null);
  const [pending, setPending] = useState(false);
  const nameId = useId();

  // 收起时清空（从触发收起的事件里做，而不是在 effect 里同步状态）：
  // 下次打开是一张干净的表单，不带着上一次的草稿与错误。
  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setName("");
      setError(null);
      setPending(false);
    }
    onOpenChange(next);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nameError = validateName(name);
    if (nameError !== null) {
      setError({ title: nameError, detail: null });
      return;
    }
    setPending(true);
    setError(null);
    const failure = await onSubmit(name.trim());
    setPending(false);
    if (failure !== null) setError(failure);
  };

  return (
    <CreateDialogShell
      title="新建应用"
      open={open}
      onOpenChange={handleOpenChange}
      error={error}
      pending={pending}
      onSubmit={handleSubmit}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={nameId}>名称</Label>
        <input
          id={nameId}
          name="name"
          value={name}
          autoComplete="off"
          onChange={(event) => setName(event.target.value)}
          className={controlClass}
        />
      </div>
    </CreateDialogShell>
  );
}

export interface CreateTableFieldDraft {
  name: string;
  type: CreatableFieldType;
  /** 单选 / 多选的选项文本（顿号分隔）；其它类型忽略。 */
  optionsText: string;
}

export interface CreateTableDraft {
  name: string;
  fields: {
    name: string;
    type: CreatableFieldType;
    options?: { name: string }[];
  }[];
}

export interface CreateTableDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 返回 null 表示已创建（由页面关闭弹层并跳转），否则返回可读的失败原因。 */
  onSubmit: (draft: CreateTableDraft) => Promise<CreateErrorCopy | null>;
}

/** 表名与初始字段：主字段与 4 个系统字段由后端建表时自动补齐，这里只列用户要加的字段。 */
export function CreateTableDialog({ open, onOpenChange, onSubmit }: CreateTableDialogProps) {
  const [name, setName] = useState("");
  const [fields, setFields] = useState<CreateTableFieldDraft[]>([]);
  const [error, setError] = useState<CreateErrorCopy | null>(null);
  const [pending, setPending] = useState(false);
  const nameId = useId();
  const fieldIdBase = useId();

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setName("");
      setFields([]);
      setError(null);
      setPending(false);
    }
    onOpenChange(next);
  };

  const updateField = (index: number, patch: Partial<CreateTableFieldDraft>) => {
    setFields((current) =>
      current.map((field, position) => (position === index ? { ...field, ...patch } : field)),
    );
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nameError = validateName(name);
    if (nameError !== null) {
      setError({ title: nameError, detail: null });
      return;
    }
    const fieldError = validateInitialFields(
      fields.map((field) => ({
        name: field.name,
        type: field.type,
        options: parseOptionNames(field.optionsText),
      })),
    );
    if (fieldError !== null) {
      setError({ title: fieldError, detail: null });
      return;
    }
    setPending(true);
    setError(null);
    const failure = await onSubmit({
      name: name.trim(),
      fields: fields.map((field) => {
        const draft = { name: field.name.trim(), type: field.type };
        if (field.type !== "single_select" && field.type !== "multi_select") return draft;
        // 后端要求单选 / 多选至少一个选项，选项 id 由服务端生成，这里只交名称。
        return {
          ...draft,
          options: parseOptionNames(field.optionsText).map((option) => ({ name: option })),
        };
      }),
    });
    setPending(false);
    if (failure !== null) setError(failure);
  };

  return (
    <CreateDialogShell
      title="新建数据表"
      open={open}
      onOpenChange={handleOpenChange}
      error={error}
      pending={pending}
      onSubmit={handleSubmit}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={nameId}>名称</Label>
        <input
          id={nameId}
          name="name"
          value={name}
          autoComplete="off"
          onChange={(event) => setName(event.target.value)}
          className={controlClass}
        />
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium text-foreground">初始字段</span>
        {fields.map((field, index) => {
          const rowNameId = fieldIdBase + "-" + index + "-name";
          const rowTypeId = fieldIdBase + "-" + index + "-type";
          const rowOptionsId = fieldIdBase + "-" + index + "-options";
          const takesOptions = field.type === "single_select" || field.type === "multi_select";
          return (
            <fieldset
              key={index}
              aria-label={"初始字段 " + (index + 1)}
              className="flex items-end gap-2 border-0 p-0"
            >
              <div className="flex flex-1 flex-col gap-1.5">
                <Label htmlFor={rowNameId}>字段名</Label>
                <input
                  id={rowNameId}
                  value={field.name}
                  autoComplete="off"
                  onChange={(event) => updateField(index, { name: event.target.value })}
                  className={controlClass}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={rowTypeId}>类型</Label>
                <select
                  id={rowTypeId}
                  value={field.type}
                  onChange={(event) =>
                    updateField(index, { type: event.target.value as CreatableFieldType })
                  }
                  className={controlClass}
                >
                  {CREATABLE_FIELD_TYPES.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              {takesOptions ? (
                <div className="flex flex-1 flex-col gap-1.5">
                  <Label htmlFor={rowOptionsId}>选项</Label>
                  <input
                    id={rowOptionsId}
                    value={field.optionsText}
                    autoComplete="off"
                    placeholder="用顿号分隔"
                    onChange={(event) => updateField(index, { optionsText: event.target.value })}
                    className={controlClass}
                  />
                </div>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={"删除初始字段 " + (index + 1)}
                onClick={() =>
                  setFields((current) => current.filter((_, position) => position !== index))
                }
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
          onClick={() =>
            setFields((current) => [...current, { name: "", type: "text", optionsText: "" }])
          }
        >
          添加初始字段
        </Button>
      </div>
    </CreateDialogShell>
  );
}
