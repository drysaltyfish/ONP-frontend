import { useApps } from "@/hooks/useApps";

import { ResourceList } from "@/features/workspace/ResourceList";

/** 应用列表：页面只编排 hooks 与路由（约定第 1 条与 docs/adr/0003）。 */
export function WorkspacePage() {
  const { apps, loading, error, reload } = useApps();

  return (
    <ResourceList
      title="维枢表格"
      items={apps}
      loading={loading}
      error={error?.message ?? null}
      onRetry={reload}
      href={(id) => "/apps/" + encodeURIComponent(id) + "/tables"}
    />
  );
}
