/**
 * 单格写入：REST + version 乐观锁（票面「写入走 REST + version 乐观锁」）。
 * 409 视作冲突：提示并重取当前页；403 视作权限拒绝：触发权限降级，后续写入不再发出（G1 的预留路径）。
 * 其它失败只报告，不推测权限：只读是服务端 403 教出来的，不是客户端猜出来的。
 * 返回值与网格的 CellCommitResult 结构一致，失败原因回给编辑会话，草稿不丢。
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

export type CellWriteResult = { ok: true } | { ok: false; reason: string };

export interface CellWriteState {
  writeCell: (
    recordId: string,
    version: number | undefined,
    fieldId: string,
    value: string,
  ) => Promise<CellWriteResult>;
  conflict: string | null;
  readOnlyReason: string | null;
  error: string | null;
  pending: boolean;
}

export function useCellWrite(tableId: string): CellWriteState {
  const transport = useTransport();
  const queryClient = useQueryClient();
  const [conflict, setConflict] = useState<string | null>(null);
  const [readOnlyReason, setReadOnlyReason] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const writeCell = useCallback(
    async (
      recordId: string,
      version: number | undefined,
      fieldId: string,
      value: string,
    ): Promise<CellWriteResult> => {
      if (readOnlyReason !== null) return { ok: false, reason: readOnlyReason };
      if (version === undefined) {
        const reason = "记录缺少版本号，无法提交";
        setError(reason);
        await invalidateRecords(queryClient, tableId);
        return { ok: false, reason };
      }
      setPending(true);
      setConflict(null);
      setError(null);
      const body: RecordWrite = { data: { [fieldId]: value }, version };
      try {
        await transport<RecordResponse>(
          "/tables/" + encodeURIComponent(tableId) + "/records/" + encodeURIComponent(recordId),
          { method: "PATCH", body: JSON.stringify(body) },
        );
        await invalidateRecords(queryClient, tableId);
        return { ok: true };
      } catch (rawError) {
        const apiError = asApiError(rawError);
        if (apiError.status === 409) {
          setConflict(apiError.message);
          await invalidateRecords(queryClient, tableId);
          return { ok: false, reason: apiError.message };
        }
        if (apiError.status === 403) {
          setReadOnlyReason(apiError.message);
          await invalidateRecords(queryClient, tableId);
          return { ok: false, reason: apiError.message };
        }
        // 其它失败也要重取：网格的乐观显示需要回到服务端值，不能留下「看起来已保存」的假象。
        setError(apiError.message);
        await invalidateRecords(queryClient, tableId);
        return { ok: false, reason: apiError.message };
      } finally {
        setPending(false);
      }
    },
    [queryClient, readOnlyReason, tableId, transport],
  );

  return { writeCell, conflict, readOnlyReason, error, pending };
}
