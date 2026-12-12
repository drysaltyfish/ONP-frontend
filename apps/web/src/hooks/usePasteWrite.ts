/**
 * 批量粘贴的写入（票 m2-frontend-05）：计划由 lib/paste 算出，本 hook 只负责发请求与汇总。
 *
 * 两种语义分开处理（spec「写入路径与批量」）：
 * - 已存在的行走 `records:batchUpdate`，逐条独立校验版本，某一行被拒不影响其余行；
 * - 超出当前页的行走 `records:batchCreate`，单事务全或无，被拒的批次一行都没写。
 * 每请求 ≤200 行、串行发送；429 退避重试一次；`limit.batch_size_exceeded` 按服务端上限再切。
 * 结果按「成功数 + 失败清单 + 整体错误」返回而不是抛出：结果面板要留在原地把后果说清。
 */
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { paths } from "@onp/api-types";

import { cellCommitFailureOf } from "@/grid/write";
import {
  clearReadOnlyReasons,
  readOnlyReasonOf,
  rememberReadOnly,
  subscribeReadOnlyReasons,
} from "@/hooks/readOnlyCache";
import type { RecordFailureKind } from "@/hooks/useRecordMutations";
import { useTransport } from "@/hooks/transport";
import { asApiError, type ApiError } from "@/lib/api";
import {
  PASTE_CHUNK_ROWS,
  type PasteCreate,
  type PasteFailure,
  type PastePlan,
  type PasteSkippedColumn,
  type PasteUpdate,
} from "@/lib/paste";
import { invalidateRecords } from "@/lib/queryKeys";
import { onSessionEnded } from "@/lib/session";

type BatchResponse =
  paths["/tables/{table_id}/records:batchUpdate"]["post"]["responses"][200]["content"]["application/json"];

/** 429 之后的退避时长：只等一次，测试传 0 免得拖慢用例。 */
const RATE_LIMIT_RETRY_MS = 1_000;

/** 整体失败：403 已把整表切成只读，429 重试后仍被限，其余按通用错误。 */
export interface PasteWriteError {
  kind: RecordFailureKind;
  reason: string;
}

/** 一次粘贴的结果：面板按它说成功数、跳过列与失败清单。 */
export interface PasteReport {
  updated: number;
  created: number;
  skipped: readonly PasteSkippedColumn[];
  failures: readonly PasteFailure[];
  error: PasteWriteError | null;
}

export interface PasteWriteState {
  paste: (plan: PastePlan) => Promise<PasteReport>;
  /** 请求在飞：入口据此禁用，避免同一片数据被提交两次。 */
  pending: boolean;
  /** 403 之后的整表只读原因；与单格写入共用同一份会话记忆。 */
  readOnlyReason: string | null;
}

interface RunResult {
  applied: number;
  failures: PasteFailure[];
  error: PasteWriteError | null;
}

type ChunkOutcome =
  | { kind: "done"; applied: number; failures: PasteFailure[] }
  | { kind: "batch_size_exceeded"; limit: number }
  | { kind: "stop"; error: PasteWriteError };

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** 服务端下调后的批量上限；不是这个错误码时返回 null。 */
function batchLimitOf(error: ApiError): number | null {
  if (error.code !== "limit.batch_size_exceeded") return null;
  const details = error.details;
  if (details === null || typeof details !== "object") return null;
  const limit = (details as { limit?: unknown }).limit;
  if (typeof limit !== "number" || !Number.isFinite(limit) || limit < 1) return null;
  return Math.floor(limit);
}

/** 全或无批次的首条失败下标（后端 details.index，0 起）：用它把失败指到具体行。 */
function firstFailedIndex(error: ApiError): number | null {
  const details = error.details;
  if (details === null || typeof details !== "object") return null;
  const index = (details as { index?: unknown }).index;
  if (typeof index !== "number" || !Number.isInteger(index) || index < 0) return null;
  return index;
}

/** 一批新建行被整批拒绝：行区间从服务端给的首条失败起算，说清「这一批一行都没写」。 */
function createBlockFailure(
  chunk: readonly PasteCreate[],
  reason: string,
  index: number | null,
): PasteFailure {
  const first = chunk[0];
  const target = index === null ? undefined : chunk[index];
  return {
    source: "create",
    row: target?.row ?? first?.row ?? 0,
    rowTo: chunk[chunk.length - 1]?.row,
    fieldId: null,
    fieldName: null,
    reason,
  };
}

/** batchUpdate 的 200 响应：results[] 是逐条结论，applied 是整批的汇总。 */
function updateOutcome(
  chunk: readonly PasteUpdate[],
  data: BatchResponse,
  fieldNames: Record<string, string>,
): ChunkOutcome {
  const results = data.results ?? [];
  const failures: PasteFailure[] = [];
  let okCount = 0;
  for (const entry of results) {
    if (entry.status !== "error") {
      okCount += 1;
      continue;
    }
    const target = entry.index === undefined ? undefined : chunk[entry.index];
    const row = target?.row ?? chunk[0]?.row ?? 0;
    const envelope = entry.error?.error;
    const mapped = cellCommitFailureOf({
      code: envelope?.code ?? "",
      message: envelope?.message ?? "写入失败",
      details: envelope?.details,
    });
    const fieldErrors = mapped.ok ? [] : (mapped.fieldErrors ?? []);
    if (fieldErrors.length === 0) {
      failures.push({
        source: "update",
        row,
        fieldId: null,
        fieldName: null,
        reason: mapped.ok ? "写入失败" : mapped.reason,
      });
      continue;
    }
    for (const fieldError of fieldErrors) {
      failures.push({
        source: "update",
        row,
        fieldId: fieldError.fieldId,
        fieldName: fieldNames[fieldError.fieldId] ?? null,
        reason: fieldError.message,
      });
    }
  }
  if (data.succeeded === false && results.length === 0) {
    return {
      kind: "done",
      applied: 0,
      failures: chunk.map((update) => ({
        source: "update" as const,
        row: update.row,
        fieldId: null,
        fieldName: null,
        reason: "服务端未写入这一批",
      })),
    };
  }
  const applied =
    typeof data.applied === "number" ? data.applied : results.length > 0 ? okCount : chunk.length;
  return { kind: "done", applied, failures };
}

/**
 * 串行切块：块内行序不变，块与块之间不并发（G6 的 20 req/s 会让大并发更容易撞 429）。
 * 服务端说上限更小时原地按新上限再切同一批，不把它当成一次失败。
 */
async function runChunks<T extends { row: number }>(
  rows: readonly T[],
  send: (chunk: readonly T[]) => Promise<ChunkOutcome>,
): Promise<RunResult> {
  const failures: PasteFailure[] = [];
  let applied = 0;
  let offset = 0;
  let limit = PASTE_CHUNK_ROWS;
  while (offset < rows.length) {
    const size = Math.max(1, Math.min(limit, rows.length - offset));
    const chunk = rows.slice(offset, offset + size);
    const outcome = await send(chunk);
    if (outcome.kind === "batch_size_exceeded") {
      if (size <= 1) {
        return {
          applied,
          failures,
          error: { kind: "error", reason: "服务端批量上限不足 1 行，无法继续切分" },
        };
      }
      limit = Math.max(1, Math.min(outcome.limit, size - 1));
      continue;
    }
    if (outcome.kind === "stop") return { applied, failures, error: outcome.error };
    applied += outcome.applied;
    failures.push(...outcome.failures);
    offset += size;
  }
  return { applied, failures, error: null };
}

export function usePasteWrite(
  tableId: string,
  options: { retryDelayMs?: number } = {},
): PasteWriteState {
  const transport = useTransport();
  const queryClient = useQueryClient();
  const retryDelayMs = options.retryDelayMs ?? RATE_LIMIT_RETRY_MS;
  const [pending, setPending] = useState(false);
  const readOnlyReason = useSyncExternalStore(
    subscribeReadOnlyReasons,
    useCallback(() => readOnlyReasonOf(tableId), [tableId]),
  );

  // 会话结束后换的是身份：上一个身份的降级不能继续压在这张表上（与单格写入同一条记忆）。
  useEffect(() => onSessionEnded(clearReadOnlyReasons), []);

  const paste = useCallback(
    async (plan: PastePlan): Promise<PasteReport> => {
      const failures: PasteFailure[] = [...plan.failures];
      const skipped = plan.skipped;
      if (readOnlyReason !== null) {
        return {
          updated: 0,
          created: 0,
          skipped,
          failures,
          error: { kind: "forbidden", reason: readOnlyReason },
        };
      }
      // 全部在本地就被拦下：一个请求都不发，失败清单直接交给结果面板。
      if (plan.updates.length === 0 && plan.creates.length === 0) {
        return { updated: 0, created: 0, skipped, failures, error: null };
      }

      setPending(true);
      try {
        const updatePath = "/tables/" + encodeURIComponent(tableId) + "/records:batchUpdate";
        const createPath = "/tables/" + encodeURIComponent(tableId) + "/records:batchCreate";

        const post = async <T>(
          path: string,
          body: unknown,
        ): Promise<{ data: T } | { error: ApiError }> => {
          const send = () => transport<T>(path, { method: "POST", body: JSON.stringify(body) });
          try {
            return { data: await send() };
          } catch (rawError) {
            const error = asApiError(rawError);
            // 429 说明这一批还没落库：退避后只重放一次，不把限流放大成重试风暴。
            if (error.status !== 429) return { error };
            await delay(retryDelayMs);
            try {
              return { data: await send() };
            } catch (retryError) {
              return { error: asApiError(retryError) };
            }
          }
        };

        const sendUpdates = async (chunk: readonly PasteUpdate[]): Promise<ChunkOutcome> => {
          const response = await post<BatchResponse>(updatePath, {
            records: chunk.map((update) => ({
              id: update.recordId,
              data: update.values,
              version: update.version,
            })),
          });
          if (!("error" in response)) return updateOutcome(chunk, response.data, plan.fieldNames);
          const error = response.error;
          const limit = batchLimitOf(error);
          if (limit !== null) return { kind: "batch_size_exceeded", limit };
          if (error.status === 403) {
            rememberReadOnly(tableId, error.message);
            return { kind: "stop", error: { kind: "forbidden", reason: error.message } };
          }
          if (error.status === 429) {
            return { kind: "stop", error: { kind: "rate_limited", reason: error.message } };
          }
          // 整批被拒时这一批一条都没写：逐行记同一条原因，不让界面把它读成「部分成功」。
          return {
            kind: "done",
            applied: 0,
            failures: chunk.map((update) => ({
              source: "update" as const,
              row: update.row,
              fieldId: null,
              fieldName: null,
              reason: error.message,
            })),
          };
        };

        const sendCreates = async (chunk: readonly PasteCreate[]): Promise<ChunkOutcome> => {
          const response = await post<BatchResponse>(createPath, {
            records: chunk.map((create) => ({ data: create.values })),
          });
          if (!("error" in response)) {
            if (response.data.succeeded === false) {
              return {
                kind: "done",
                applied: 0,
                failures: [createBlockFailure(chunk, "服务端未写入这一批", null)],
              };
            }
            const results = response.data.results ?? [];
            const okCount = results.filter((entry) => entry.status === "ok").length;
            const applied =
              typeof response.data.applied === "number"
                ? response.data.applied
                : results.length > 0
                  ? okCount
                  : chunk.length;
            return { kind: "done", applied, failures: [] };
          }
          const error = response.error;
          const limit = batchLimitOf(error);
          if (limit !== null) return { kind: "batch_size_exceeded", limit };
          if (error.status === 403) {
            rememberReadOnly(tableId, error.message);
            return { kind: "stop", error: { kind: "forbidden", reason: error.message } };
          }
          if (error.status === 429) {
            return { kind: "stop", error: { kind: "rate_limited", reason: error.message } };
          }
          // 全或无：这一批一条都没写，失败指到服务端给的首条失败行。
          return {
            kind: "done",
            applied: 0,
            failures: [createBlockFailure(chunk, error.message, firstFailedIndex(error))],
          };
        };

        const updateResult = await runChunks(plan.updates, sendUpdates);
        failures.push(...updateResult.failures);
        let created = 0;
        let error = updateResult.error;
        if (error === null) {
          const createResult = await runChunks(plan.creates, sendCreates);
          failures.push(...createResult.failures);
          created = createResult.applied;
          error = createResult.error;
        }
        // 发过请求就重取当前页：部分成功、冲突与降级都必须让网格回到服务端值。
        await invalidateRecords(queryClient, tableId);
        return { updated: updateResult.applied, created, skipped, failures, error };
      } finally {
        setPending(false);
      }
    },
    [queryClient, readOnlyReason, retryDelayMs, tableId, transport],
  );

  return { paste, pending, readOnlyReason };
}
