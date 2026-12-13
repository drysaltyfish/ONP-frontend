/**
 * 单格写入：REST + version 乐观锁（票面「写入走 REST + version 乐观锁」）。
 * 409 视作冲突：提示并重取当前页；403 视作权限拒绝：触发权限降级，后续写入不再发出（G1 的预留路径）。
 * 其它失败只报告，不推测权限：只读是服务端 403 教出来的，不是客户端猜出来的。
 * 返回值是网格接缝上的 CellCommitResult（grid/types.ts），失败原因回给编辑会话，草稿不丢。
 */
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { paths } from "@onp/api-types";

import { useTransport } from "@/hooks/transport";
import {
  clearReadOnlyReasons,
  readOnlyReasonOf,
  rememberReadOnly,
  subscribeReadOnlyReasons,
} from "@/hooks/readOnlyCache";
import type { CellCommitResult } from "@/grid/types";
import { cellCommitFailureOf } from "@/grid/write";
import { asApiError } from "@/lib/api";
import type { RecordWrite } from "@/lib/contract";
import { invalidateRecords } from "@/lib/queryKeys";
import { onSessionEnded } from "@/lib/session";

type RecordResponse =
  paths["/tables/{table_id}/records/{record_id}"]["patch"]["responses"][200]["content"]["application/json"];

export interface CellWriteState {
  writeCell: (
    recordId: string,
    version: number | undefined,
    fieldId: string,
    value: unknown,
  ) => Promise<CellCommitResult>;
  conflict: string | null;
  readOnlyReason: string | null;
  error: string | null;
  /** 每次冲突/失败/降级事件递增：Toast 按事件序号去重，同一原因的第二次也要提示。 */
  feedbackSeq: number;
  pending: boolean;
}

export function useCellWrite(tableId: string): CellWriteState {
  const transport = useTransport();
  const queryClient = useQueryClient();
  const [conflict, setConflict] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedbackSeq, setFeedbackSeq] = useState(0);
  const [pending, setPending] = useState(false);
  // 降级记在本页会话里，组件 state 不持有它：换表回来、换路由再回来都不该为同一张表再吃一次 403，
  // 而一张表的 403 也不能漂到别的表上（hooks/readOnlyCache.ts）。
  const readOnlyReason = useSyncExternalStore(
    subscribeReadOnlyReasons,
    useCallback(() => readOnlyReasonOf(tableId), [tableId]),
  );

  // 会话结束后换的是身份：上一个身份的降级不能继续压在这张表上。
  useEffect(() => onSessionEnded(clearReadOnlyReasons), []);

  const writeCell = useCallback(
    async (
      recordId: string,
      version: number | undefined,
      fieldId: string,
      value: unknown,
    ): Promise<CellCommitResult> => {
      if (readOnlyReason !== null) return { ok: false, reason: readOnlyReason };
      if (version === undefined) {
        const reason = "记录缺少版本号，无法提交";
        setError(reason);
        setFeedbackSeq((current) => current + 1);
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
          setFeedbackSeq((current) => current + 1);
          await invalidateRecords(queryClient, tableId);
          return { ok: false, reason: apiError.message };
        }
        if (apiError.status === 403) {
          // 降级同样是一次性事件：用户需要看到「这张表已转为只读」，
          // 常驻的工具栏状态行只说明原因、不宣告后果（约定第 3 条）。
          rememberReadOnly(tableId, apiError.message);
          setFeedbackSeq((current) => current + 1);
          await invalidateRecords(queryClient, tableId);
          return { ok: false, reason: apiError.message };
        }
        // 其它失败也要重取：网格的乐观显示需要回到服务端值，不能留下「看起来已保存」的假象。
        setError(apiError.message);
        setFeedbackSeq((current) => current + 1);
        await invalidateRecords(queryClient, tableId);
        // 422 的 details.fields[] 与 field.readonly 在这里翻成网格接缝的逐字段信息
        // （422 validation.invalid → fieldErrors；field.readonly → readOnlyFields）。
        return cellCommitFailureOf(apiError);
      } finally {
        setPending(false);
      }
    },
    [queryClient, readOnlyReason, tableId, transport],
  );

  return { writeCell, conflict, readOnlyReason, error, feedbackSeq, pending };
}
