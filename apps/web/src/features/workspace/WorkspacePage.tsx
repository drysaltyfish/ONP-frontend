import { useState } from "react";
import { useNavigate } from "react-router";

import { CreateAppDialog } from "@/features/workspace/CreateDialogs";
import { ResourceList } from "@/features/workspace/ResourceList";
import { describeCreateError } from "@/features/workspace/createForm";
import { useApps } from "@/hooks/useApps";
import { useWorkspaceMutations } from "@/hooks/useWorkspaceMutations";
import { appTablesPath } from "@/lib/paths";

const CREATE_LABEL = "新建应用";

/** 应用列表：页面只编排 hooks 与路由（约定第 1 条与 docs/adr/0003）。 */
export function WorkspacePage() {
  const { apps, loading, error, reload } = useApps();
  const { createApp } = useWorkspaceMutations();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);

  const handleCreate = async (name: string) => {
    const outcome = await createApp({ name });
    // 成功与冲突都重取列表：列表是服务端事实，409 往往意味着别的客户端先建了同名。
    reload();
    if (!outcome.ok) return describeCreateError(outcome.error, "app");
    // 成功后直接进新应用：后端已在同一事务里建好默认表，下一步就是选表或建表。
    setCreating(false);
    void navigate(appTablesPath(outcome.appId));
    return null;
  };

  const openCreate = () => setCreating(true);

  return (
    <>
      <ResourceList
        items={apps}
        loading={loading}
        error={error?.message ?? null}
        onRetry={reload}
        href={appTablesPath}
        emptyTitle="没有应用"
        emptyActionLabel={CREATE_LABEL}
        onEmptyAction={openCreate}
        action={{ label: CREATE_LABEL, onSelect: openCreate }}
        kind="app"
      />
      <CreateAppDialog open={creating} onOpenChange={setCreating} onSubmit={handleCreate} />
    </>
  );
}
