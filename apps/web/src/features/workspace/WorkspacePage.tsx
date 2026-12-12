import { useState } from "react";

import { useApps } from "@/hooks/useApps";
import { appTablesPath } from "@/lib/paths";

import { ResourceList } from "@/features/workspace/ResourceList";

const CREATE_HINT = "新建应用尚未接入后端";

/** 应用列表：页面只编排 hooks 与路由（约定第 1 条与 docs/adr/0003）。 */
export function WorkspacePage() {
  const { apps, loading, error, reload } = useApps();
  const [emptyHint, setEmptyHint] = useState<string | null>(null);

  return (
    <ResourceList
      items={apps}
      loading={loading}
      error={error?.message ?? null}
      onRetry={reload}
      href={appTablesPath}
      emptyTitle="没有应用"
      emptyActionLabel="新建应用"
      onEmptyAction={() => setEmptyHint(CREATE_HINT)}
      emptyHint={emptyHint}
    />
  );
}
