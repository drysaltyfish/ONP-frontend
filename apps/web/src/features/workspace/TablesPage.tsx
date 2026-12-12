import { useParams } from "react-router";

import { useTables } from "@/hooks/useTables";

import { ResourceList } from "@/features/workspace/ResourceList";

/** 某个应用下的表列表：点进表即进入记录页。 */
export function TablesPage() {
  const { appId = "" } = useParams();
  const { tables, loading, error, reload } = useTables(appId);

  return (
    <ResourceList
      title="数据表"
      items={tables}
      loading={loading}
      error={error?.message ?? null}
      onRetry={reload}
      href={(id) => "/apps/" + encodeURIComponent(appId) + "/tables/" + encodeURIComponent(id)}
    />
  );
}
