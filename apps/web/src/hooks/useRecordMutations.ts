/**
 * 记录级写入：新建与删除（票 m2-frontend-04）。
 *
 * 写入路径与单格一致：REST + 服务端权威，成功后失效当前页重取；不在这里做乐观行。
 * 失败分支按 spec「错误口径」收敛成结果对象，由表单/确认框原地显示：
 * - 422：details.fields[] 落到具体字段，草稿不丢；不刷新、不降级。
 * - 409：冲突（删除时版本对不上），提示并重取，界面回到服务端状态。
 * - 403：整表降级只读（与单格写入共用 hooks/readOnlyCache 的会话记忆），之后不再发写入。
 * - 429：限流提示，不刷新，用户原地重试。
 *
 * 结果按成功 / 失败返回而不是抛出：弹层要留在原地显示原因（同 useWorkspaceMutations）。
 */
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { paths } from "@onp/api-types";

import type { CellFieldError } from "@/grid/types";
import { cellCommitFailureOf } from "@/grid/write";
import { useTransport } from "@/hooks/transport";
import {
  clearReadOnlyReasons,
  readOnlyReasonOf,
  rememberReadOnly,
  subscribeReadOnlyReasons,
} from "@/hooks/readOnlyCache";
import { asApiError } from "@/lib/api";
import { invalidateRecords } from "@/lib/queryKeys";
import { onSessionEnded } from "@/lib/session";

type RecordCreateResponse =
  paths["/tables/{table_id}/records"]["post"]["responses"][201]["content"]["application/json"];

/**
 * 失败分类：界面按它决定文案与可用动作，不解析错误码字符串。
 * invalid / conflict / rate_limited 都留在原地可重试；forbidden 已经触发整表降级。
 */
export type RecordFailureKind = "invalid" | "conflict" | "rate_limited" | "forbidden" | "error";

export type CreateRecordResult =
  | { ok: true; recordId: string | null }
  | {
      ok: false;
      kind: RecordFailureKind;
      reason: string;
      /** 422 validation.invalid 的逐字段原因：落到表单对应输入下。 */
      fieldErrors?: readonly CellFieldError[];
    };

export type DeleteRecordResult =
  | { ok: true }
  | { ok: false; kind: RecordFailureKind; reason: string };

export interface RecordMutationsState {
  createRecord: (data: Record<string, unknown>) => Promise<CreateRecordResult>;
  deleteRecord: (recordId: string) => Promise<DeleteRecordResult>;
  /** 403 之后的整表只读原因；与单格写入读的是同一份会话记忆。 */
  readOnlyReason: string | null;
  /** 新建或删除请求在飞：入口与提交按钮据此禁用，避免重复提交。 */
  pending: boolean;
}

function failureKind(status: number): RecordFailureKind {
  if (status === 422) return "invalid";
  if (status === 409) return "conflict";
  if (status === 403) return "forbidden";
  if (status === 429) return "rate_limited";
  return "error";
}

function recordPath(tableId: string): string {
  return "/tables/" + encodeURIComponent(tableId) + "/records";
}

function recordPathOf(tableId: string, recordId: string): string {
  return recordPath(tableId) + "/" + encodeURIComponent(recordId);
}

export function useRecordMutations(tableId: string): RecordMutationsState {
  const transport = useTransport();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const readOnlyReason = useSyncExternalStore(
    subscribeReadOnlyReasons,
    useCallback(() => readOnlyReasonOf(tableId), [tableId]),
  );

  // 会话结束后换的是身份：上一个身份的降级不能继续压在这张表上（与 useCellWrite 同一条记忆）。
  useEffect(() => onSessionEnded(clearReadOnlyReasons), []);

  const createRecord = useCallback(
    async (data: Record<string, unknown>): Promise<CreateRecordResult> => {
      if (readOnlyReason !== null) {
        return { ok: false, kind: "forbidden", reason: readOnlyReason };
      }
      setPending(true);
      try {
        const created = await transport<RecordCreateResponse>(recordPath(tableId), {
          method: "POST",
          body: JSON.stringify({ data }),
        });
        await invalidateRecords(queryClient, tableId);
        return { ok: true, recordId: created?.id ?? null };
      } catch (rawError) {
        const apiError = asApiError(rawError);
        const kind = failureKind(apiError.status);
        if (kind === "forbidden") {
          rememberReadOnly(tableId, apiError.message);
          await invalidateRecords(queryClient, tableId);
          return { ok: false, kind, reason: apiError.message };
        }
        // 冲突说明服务端状态已经变了（例如唯一性被抢占）：重取，不让界面留在猜测里。
        if (kind === "conflict") {
          await invalidateRecords(queryClient, tableId);
          return { ok: false, kind, reason: apiError.message };
        }
        // 422 / 429 / 其它：这次提交没通过，服务端状态没变，不刷新。
        if (kind === "invalid") {
          const failure = cellCommitFailureOf(apiError);
          if (failure.ok) return { ok: false, kind, reason: apiError.message };
          return { ok: false, kind, reason: failure.reason, fieldErrors: failure.fieldErrors };
        }
        return { ok: false, kind, reason: apiError.message };
      } finally {
        setPending(false);
      }
    },
    [queryClient, readOnlyReason, tableId, transport],
  );

  const deleteRecord = useCallback(
    async (recordId: string): Promise<DeleteRecordResult> => {
      if (readOnlyReason !== null) {
        return { ok: false, kind: "forbidden", reason: readOnlyReason };
      }
      setPending(true);
      try {
        await transport<undefined>(recordPathOf(tableId, recordId), { method: "DELETE" });
        // 204 没有响应体：按服务端为准重取当前页，而不是从本地列表里摘一行。
        await invalidateRecords(queryClient, tableId);
        return { ok: true };
      } catch (rawError) {
        const apiError = asApiError(rawError);
        const kind = failureKind(apiError.status);
        if (kind === "forbidden") {
          rememberReadOnly(tableId, apiError.message);
          await invalidateRecords(queryClient, tableId);
          return { ok: false, kind, reason: apiError.message };
        }
        if (kind === "conflict") {
          // 版本冲突：别人改过这一行，界面必须回到服务端值再让用户决定。
          await invalidateRecords(queryClient, tableId);
          return { ok: false, kind, reason: apiError.message };
        }
        if (kind === "rate_limited") {
          return { ok: false, kind, reason: apiError.message };
        }
        // 其它失败（5xx、网络）留在原地可重试，但要让网格回到服务端值，避免「看起来已删」。
        await invalidateRecords(queryClient, tableId);
        return { ok: false, kind, reason: apiError.message };
      } finally {
        setPending(false);
      }
    },
    [queryClient, readOnlyReason, tableId, transport],
  );

  return { createRecord, deleteRecord, readOnlyReason, pending };
}
