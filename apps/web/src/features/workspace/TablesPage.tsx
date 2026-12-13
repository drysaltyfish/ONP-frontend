import { useState } from "react";
import { useNavigate, useParams } from "react-router";

import { CreateTableDialog, type CreateTableDraft } from "@/features/workspace/CreateDialogs";
import { ResourceList } from "@/features/workspace/ResourceList";
import { TableFieldsDialog } from "@/features/workspace/TableFieldsDialog";
import { describeCreateError } from "@/features/workspace/createForm";
import { useTables } from "@/hooks/useTables";
import { useWorkspaceMutations } from "@/hooks/useWorkspaceMutations";
import { tableRecordsPath } from "@/lib/paths";

const CREATE_LABEL = "新建数据表";
const FIELDS_LABEL = "字段";

/** 某个应用下的表列表：点进表即进入记录页。 */
export function TablesPage() {
  const { appId = "" } = useParams();
  const { tables, loading, error, reload } = useTables(appId);
  const { createTable } = useWorkspaceMutations();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  // 字段管理只对选中的那一张表挂载：hooks 不为「还没选表」发请求。
  const [fieldsTarget, setFieldsTarget] = useState<{ id: string; name: string } | null>(null);

  const handleCreate = async (draft: CreateTableDraft) => {
    const outcome = await createTable(appId, draft);
    // 成功与冲突都重取列表：列表是服务端事实，409 往往意味着别的客户端先建了同名。
    reload();
    if (!outcome.ok) return describeCreateError(outcome.error, "table");
    // 新表已有主字段与系统字段，直接进记录页就能开始录入。
    setCreating(false);
    void navigate(tableRecordsPath(appId, outcome.tableId));
    return null;
  };

  const openCreate = () => setCreating(true);

  const openFields = (id: string) => {
    const target = tables.find((table) => table.id === id);
    setFieldsTarget({ id, name: target?.name ?? id });
  };

  return (
    <>
      <ResourceList
        items={tables}
        loading={loading}
        error={error?.message ?? null}
        onRetry={reload}
        href={(id) => tableRecordsPath(appId, id)}
        emptyTitle="没有数据表"
        emptyActionLabel={CREATE_LABEL}
        onEmptyAction={openCreate}
        action={{ label: CREATE_LABEL, onSelect: openCreate }}
        itemAction={{ label: FIELDS_LABEL, onSelect: openFields }}
      />
      <CreateTableDialog open={creating} onOpenChange={setCreating} onSubmit={handleCreate} />
      {fieldsTarget === null ? null : (
        <TableFieldsDialog
          key={fieldsTarget.id}
          tableId={fieldsTarget.id}
          tableName={fieldsTarget.name}
          open
          onOpenChange={(next) => {
            if (!next) setFieldsTarget(null);
          }}
        />
      )}
    </>
  );
}
