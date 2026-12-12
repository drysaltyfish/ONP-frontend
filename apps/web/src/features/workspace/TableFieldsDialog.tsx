import { useFieldMutations } from "@/hooks/useFieldMutations";
import { useFields } from "@/hooks/useFields";
import { FieldPanel, type FieldDeleteOutcome } from "@/features/workspace/FieldPanel";
import {
  describeFieldError,
  fieldCreateBody,
  fieldPatchBody,
  moveFieldIds,
  type FieldDraft,
  type FieldErrorCopy,
} from "@/features/workspace/fieldRules";
import type { Field } from "@/lib/contract";

export interface TableFieldsDialogProps {
  tableId: string;
  tableName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** 客户端合成的错误：字段没有 id 时无法拼请求路径，按失败返回而不是静默不发。 */
function missingFieldId(): FieldErrorCopy {
  return { title: "该字段缺少标识，无法提交", detail: null };
}

/**
 * 单张表的字段管理容器（票 m2-frontend-10）：把 hooks 的结果接到展示面板上。
 * 表列表页只在选中某张表时挂载它——hooks 因此不会为「还没选表」发请求。
 * 写入口不持有 QueryClient，页面在测试里不必套 Provider（与票 09 的取舍一致）。
 */
export function TableFieldsDialog({
  tableId,
  tableName,
  open,
  onOpenChange,
}: TableFieldsDialogProps) {
  const { fields, loading, error, reload } = useFields(tableId);
  const { createField, updateField, deleteField, restoreField, reorderFields, mutating } =
    useFieldMutations(tableId);

  const handleCreate = async (draft: FieldDraft) => {
    const outcome = await createField(fieldCreateBody(draft));
    reload();
    return outcome.ok ? null : describeFieldError(outcome.error);
  };

  const handleUpdate = async (field: Field, draft: FieldDraft) => {
    if (field.id === undefined) return missingFieldId();
    const outcome = await updateField(field.id, fieldPatchBody(draft, field));
    reload();
    return outcome.ok ? null : describeFieldError(outcome.error);
  };

  const handleDelete = async (field: Field): Promise<FieldDeleteOutcome> => {
    if (field.id === undefined) return { ok: false, error: missingFieldId() };
    const outcome = await deleteField(field.id);
    reload();
    if (!outcome.ok) return { ok: false, error: describeFieldError(outcome.error) };
    return {
      ok: true,
      warnings: outcome.warnings.map((warning) => ({
        viewName: warning.viewName,
        message: warning.message,
      })),
    };
  };

  const handleRestore = async (fieldId: string) => {
    const outcome = await restoreField(fieldId);
    reload();
    return outcome.ok ? null : describeFieldError(outcome.error);
  };

  const handleMove = async (field: Field, delta: number) => {
    const index = fields.findIndex((candidate) => candidate.id === field.id);
    const ids = moveFieldIds(fields, index, delta);
    // 主字段固定首位、越界或字段缺 id 时本地就算不出完整排列：不动，也不发请求。
    if (ids === null) return null;
    const outcome = await reorderFields(ids, fields);
    reload();
    return outcome.ok ? null : describeFieldError(outcome.error);
  };

  return (
    <FieldPanel
      open={open}
      onOpenChange={onOpenChange}
      tableName={tableName}
      fields={fields}
      loading={loading}
      loadError={error?.message ?? null}
      mutating={mutating}
      onCreate={handleCreate}
      onUpdate={handleUpdate}
      onDelete={handleDelete}
      onRestore={handleRestore}
      onMove={handleMove}
      onRetry={reload}
    />
  );
}
