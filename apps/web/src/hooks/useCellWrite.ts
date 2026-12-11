/**
 * 单格写入：REST + version 乐观锁。冲突与权限降级在下一条提交补齐。
 */
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import type { paths } from "@onp/api-types";

import { useTransport } from "@/hooks/transport";
import { asApiError } from "@/lib/api";
import type { RecordWrite } from "@/lib/contract";
import { invalidateRecords } from "@/lib/queryKeys";

type RecordResponse =
  paths["/tables/{table_id}/records/{record_id}"]["patch"]["responses"][200]["content"]["application/json"];

export interface CellWriteState {
  writeCell: (
    recordId: string,
    version: number | undefined,
    fieldId: string,
    value: string,
  ) => Promise<boolean>;
  conflict: string | null;
  readOnlyReason: string | null;
  error: string | null;
  pending: boolean;
}

export function useCellWrite(tableId: string): CellWriteState {
  const transport = useTransport();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const writeCell = useCallback(
    async (
      recordId: string,
      version: number | undefined,
      fieldId: string,
      value: string,
    ): Promise<boolean> => {
      if (version === undefined) {
        setError("记录缺少版本号，无法提交");
        await invalidateRecords(queryClient, tableId);
        return false;
      }
      setPending(true);
      setError(null);
      const body: RecordWrite = { data: { [fieldId]: value }, version };
      try {
        await transport<RecordResponse>(
          "/tables/" + encodeURIComponent(tableId) + "/records/" + encodeURIComponent(recordId),
          { method: "PATCH", body: JSON.stringify(body) },
        );
        await invalidateRecords(queryClient, tableId);
        return true;
      } catch (rawError) {
        setError(asApiError(rawError).message);
        await invalidateRecords(queryClient, tableId);
        return false;
      } finally {
        setPending(false);
      }
    },
    [queryClient, tableId, transport],
  );

  return { writeCell, conflict: null, readOnlyReason: null, error, pending };
}
