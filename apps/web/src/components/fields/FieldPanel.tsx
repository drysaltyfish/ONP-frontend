import { useState } from "react";

import { AppDialogContent } from "@/components/common/AppDialogContent";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { Notice } from "@/components/common/Notice";
import { Skeleton } from "@/components/common/Skeleton";
import { AppButton } from "@/components/common/AppButton";
import { Dialog, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FieldForm } from "@/components/fields/FieldForm";
import {
  FIELD_TYPE_LABELS,
  isSystemField,
  type FieldDraft,
  type FieldErrorCopy,
} from "@/lib/fieldRules";
import type { Field } from "@/lib/contract";

/** 删除字段后视图的降级提示：来自 GET /views/{id} 的 warnings，由数据层取回。 */
export interface FieldDeleteWarning {
  viewName: string;
  message: string | null;
}

export type FieldDeleteOutcome =
  | { ok: true; warnings: readonly FieldDeleteWarning[] }
  | { ok: false; error: FieldErrorCopy };

export interface FieldPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 表名只用于标题；记录页拿不到表名时传 null，标题退化为「字段」。 */
  tableName: string | null;
  fields: Field[];
  loading: boolean;
  loadError: string | null;
  /** 有写请求在飞：动作按钮据此禁用。 */
  mutating: boolean;
  /** 提交动作返回 null 表示成功，否则返回可读原因（表单留在原地显示）。 */
  onCreate: (draft: FieldDraft) => Promise<FieldErrorCopy | null>;
  onUpdate: (field: Field, draft: FieldDraft) => Promise<FieldErrorCopy | null>;
  onDelete: (field: Field) => Promise<FieldDeleteOutcome>;
  onRestore: (fieldId: string) => Promise<FieldErrorCopy | null>;
  /** delta 为 -1 上移 / +1 下移；排列由外层按全量顺序提交。 */
  onMove: (field: Field, delta: number) => Promise<FieldErrorCopy | null>;
  onRetry: () => void;
}

/** 面板正文的三种形态：列表、新建、编辑。表单嵌在同一个弹层里，避免叠加两层模态。 */
type PanelView = { kind: "list" } | { kind: "create" } | { kind: "edit"; field: Field };

function fieldName(field: Field): string {
  return field.name ?? field.id ?? "";
}

/** 小号标记：主字段与必填 / 唯一这类声明性属性，与操作按钮分开。 */
function Mark({ children }: { children: string }) {
  return (
    <span className="rounded-sm border border-border px-1.5 text-xs text-muted-foreground">
      {children}
    </span>
  );
}

/**
 * 字段管理面板（票 m2-frontend-10）：字段列表、排序、删除与恢复回执。
 * 主字段固定首位：它没有删除与上移入口；系统字段没有编辑与删除入口（随建表生成，服务端维护）。
 * 删除先就地确认，不弹第二层模态；回执里给一次 30 天内的恢复入口，不做回收站页面。
 */
export function FieldPanel({
  open,
  onOpenChange,
  tableName,
  fields,
  loading,
  loadError,
  mutating,
  onCreate,
  onUpdate,
  onDelete,
  onRestore,
  onMove,
  onRetry,
}: FieldPanelProps) {
  const [view, setView] = useState<PanelView>({ kind: "list" });
  const [pendingDelete, setPendingDelete] = useState<Field | null>(null);
  const [receipt, setReceipt] = useState<{
    name: string;
    fieldId: string;
    warnings: readonly FieldDeleteWarning[];
  } | null>(null);
  const [mutationError, setMutationError] = useState<FieldErrorCopy | null>(null);

  const backToList = () => {
    setMutationError(null);
    setPendingDelete(null);
    setView({ kind: "list" });
  };

  const submitCreate = async (draft: FieldDraft) => {
    const failure = await onCreate(draft);
    if (failure === null) {
      setMutationError(null);
      setView({ kind: "list" });
    }
    return failure;
  };

  const submitEdit = async (field: Field, draft: FieldDraft) => {
    const failure = await onUpdate(field, draft);
    if (failure === null) {
      setMutationError(null);
      setView({ kind: "list" });
    }
    return failure;
  };

  const move = async (field: Field, delta: number) => {
    setMutationError(null);
    const failure = await onMove(field, delta);
    if (failure !== null) setMutationError(failure);
  };

  const remove = async (field: Field) => {
    setMutationError(null);
    const outcome = await onDelete(field);
    setPendingDelete(null);
    if (!outcome.ok) {
      setMutationError(outcome.error);
      return;
    }
    setReceipt({
      name: fieldName(field),
      fieldId: field.id ?? "",
      warnings: outcome.warnings,
    });
  };

  const restore = async (fieldId: string) => {
    setMutationError(null);
    const failure = await onRestore(fieldId);
    if (failure === null) setReceipt(null);
    else setMutationError(failure);
  };

  const title =
    view.kind === "create"
      ? "新建字段"
      : view.kind === "edit"
        ? "编辑字段「" + fieldName(view.field) + "」"
        : tableName === null
          ? "字段"
          : "「" + tableName + "」的字段";

  const warningText =
    receipt === null
      ? null
      : receipt.warnings
          .map((warning) => "视图「" + warning.viewName + "」不再显示该字段")
          .join("；");

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) backToList();
        onOpenChange(next);
      }}
    >
      <AppDialogContent aria-describedby={undefined} className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>

        {/*
          设计 token 例外：弹层正文按视口高度封顶。token 是设计刻度（间距 / 字号 / 行高），
          视口比例不在刻度里；生成件的下拉也只按「可用高度」封顶，同一类需求。
            design-token-exception: 视口比例不属设计刻度，字段列表需要滚动，避免把弹层撑出屏幕
        */}
        {view.kind === "list" ? (
          <div className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto">
            {loading ? <Skeleton variant="list" rows={4} /> : null}
            {!loading && loadError !== null ? (
              <ErrorState message={loadError} onRetry={onRetry} />
            ) : null}

            {!loading && loadError === null && fields.length === 0 ? (
              <EmptyState
                title="没有字段"
                actions={[{ label: "添加字段", onSelect: () => setView({ kind: "create" }) }]}
              />
            ) : null}

            {!loading && loadError === null && fields.length > 0 ? (
              <ul className="flex flex-col gap-1">
                {fields.map((field, index) => {
                  const name = fieldName(field);
                  const primary = field.is_primary === true;
                  const system = isSystemField(field);
                  const last = index === fields.length - 1;
                  return (
                    <li
                      key={field.id ?? index}
                      className="flex items-center gap-2 rounded-md border border-border bg-panel px-3 py-2"
                    >
                      <span className="text-sm font-medium text-foreground">{name}</span>
                      <span className="text-xs text-muted-foreground">
                        {FIELD_TYPE_LABELS[field.type ?? "text"]}
                      </span>
                      {primary ? <Mark>主字段</Mark> : null}
                      {field.required === true ? <Mark>必填</Mark> : null}
                      {field.unique === true ? <Mark>唯一</Mark> : null}
                      <span className="ml-auto flex items-center gap-1">
                        <AppButton
                          type="button"
                          variant="ghost"
                          size="xs"
                          aria-label={"上移「" + name + "」"}
                          disabled={primary || index <= 1 || mutating}
                          onClick={() => void move(field, -1)}
                        >
                          上移
                        </AppButton>
                        <AppButton
                          type="button"
                          variant="ghost"
                          size="xs"
                          aria-label={"下移「" + name + "」"}
                          disabled={primary || last || mutating}
                          onClick={() => void move(field, 1)}
                        >
                          下移
                        </AppButton>
                        {system ? null : (
                          <AppButton
                            type="button"
                            variant="ghost"
                            size="xs"
                            aria-label={"编辑「" + name + "」"}
                            disabled={mutating}
                            onClick={() => setView({ kind: "edit", field })}
                          >
                            编辑
                          </AppButton>
                        )}
                        {system ? null : (
                          <AppButton
                            type="button"
                            variant="ghost"
                            size="xs"
                            aria-label={"删除「" + name + "」"}
                            disabled={primary || mutating}
                            onClick={() => setPendingDelete(field)}
                          >
                            删除
                          </AppButton>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : null}

            {pendingDelete === null ? null : (
              <div className="flex flex-col gap-2 rounded-md border border-destructive p-3">
                <p className="text-sm text-foreground">
                  {"删除「" +
                    fieldName(pendingDelete) +
                    "」后，该字段与它的全部值会归档，30 天内可恢复；引用它的视图会给出降级提示。"}
                </p>
                <div className="flex gap-2">
                  <AppButton
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPendingDelete(null)}
                  >
                    取消
                  </AppButton>
                  <AppButton
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={mutating}
                    onClick={() => void remove(pendingDelete)}
                  >
                    删除
                  </AppButton>
                </div>
              </div>
            )}

            {receipt === null ? null : (
              <div className="flex flex-col gap-2">
                <Notice title={"「" + receipt.name + "」已归档，30 天内可恢复"}>
                  {warningText === null || warningText === "" ? undefined : warningText}
                </Notice>
                <AppButton
                  type="button"
                  variant="outline"
                  size="sm"
                  className="self-start"
                  aria-label={"恢复「" + receipt.name + "」"}
                  disabled={mutating}
                  onClick={() => void restore(receipt.fieldId)}
                >
                  恢复
                </AppButton>
              </div>
            )}

            {mutationError === null ? null : (
              <Notice tone="destructive" title={mutationError.title}>
                {mutationError.detail === null ? undefined : mutationError.detail}
              </Notice>
            )}

            <div className="flex items-center justify-between gap-2">
              <AppButton
                type="button"
                variant="outline"
                size="sm"
                disabled={mutating}
                onClick={() => setView({ kind: "create" })}
              >
                添加字段
              </AppButton>
              <AppButton
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onOpenChange(false)}
              >
                关闭
              </AppButton>
            </div>
          </div>
        ) : (
          <FieldForm
            key={view.kind === "edit" ? (view.field.id ?? "edit") : "create"}
            field={view.kind === "edit" ? view.field : null}
            onSubmit={(draft) =>
              view.kind === "edit" ? submitEdit(view.field, draft) : submitCreate(draft)
            }
            onCancel={backToList}
          />
        )}
      </AppDialogContent>
    </Dialog>
  );
}
