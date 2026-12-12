import { useState } from "react";
import { useParams } from "react-router";

import { useTables } from "@/hooks/useTables";
import { tableRecordsPath } from "@/lib/paths";

import { ResourceList } from "@/features/workspace/ResourceList";

const CREATE_HINT = "新建数据表尚未接入后端";

/** 某个应用下的表列表：点进表即进入记录页。 */
export function TablesPage() {
  const { appId = "" } = useParams();
  const { tables, loading, error, reload } = useTables(appId);
  const [emptyHint, setEmptyHint] = useState<string | null>(null);

  return (
    <ResourceList
      items={tables}
      loading={loading}
      error={error?.message ?? null}
      onRetry={reload}
      href={(id) => tableRecordsPath(appId, id)}
      emptyTitle="没有数据表"
      emptyActionLabel="新建数据表"
      onEmptyAction={() => setEmptyHint(CREATE_HINT)}
      emptyHint={emptyHint}
    />
  );
}
