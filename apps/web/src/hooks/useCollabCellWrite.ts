/**
 * 单元格写入走协同（票 m2-frontend-19）。
 *
 * 连接就绪时把编辑会话的提交意图交给协同桥：本地先显示草稿，收到 op_applied 才确认；
 * 未就绪、被拒或确认超时时退回 REST（PATCH + version），界面据此标出「非实时」。
 * 帧只是提示：确认按 op id 匹配，远端值按服务端下发的原始 JSON 回写缓存。
 */
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";

import { applyCellToPages, removeRecordFromPages } from "@/hooks/collab/recordsCache";
import { useCellWrite, type CellWriteState } from "@/hooks/useCellWrite";
import type { CollabConnectionState } from "@/hooks/useCollabConnection";
import type { CellCommitResult } from "@/grid/types";
import { invalidateRecords } from "@/lib/queryKeys";

/** 等不到确认就退回「失败」：不把编辑器吊在提交态，服务端可能已生效的部分靠重取对齐。 */
const ACK_TIMEOUT_MS = 8_000;

interface PendingWrite {
  resolve: (result: CellCommitResult) => void;
  timer: ReturnType<typeof setTimeout>;
  recordId: string;
  fieldId: string;
}

export interface CollabCellWriteState extends CellWriteState {
  /** realtime = 提交走协同并等待确认；rest = 退回 PATCH + version。 */
  mode: "realtime" | "rest";
  collabStatus: CollabConnectionState["status"];
}

export function useCollabCellWrite(
  tableId: string,
  connection: CollabConnectionState,
): CollabCellWriteState {
  const queryClient = useQueryClient();
  const rest = useCellWrite(tableId);
  const [conflict, setConflict] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedbackSeq, setFeedbackSeq] = useState(0);
  const pending = useRef(new Map<string, PendingWrite>());
  // 自己发出的 op id：只有自己的确认才知道「覆盖了别人」；远端帧的 op id 不该走这个判断。
  const ownOps = useRef(new Set<string>());
  const { subscribe, ready, bridge, sync } = connection;
  // 补齐期间也走 REST：新写入与补回来的旧帧谁先谁后，不该由客户端猜。
  const realtime = ready && sync === "ready";

  const report = useCallback((message: string) => {
    setError(message);
    setFeedbackSeq((current) => current + 1);
  }, []);

  useEffect(() => {
    return subscribe((effect) => {
      switch (effect.kind) {
        case "cell": {
          applyCellToPages(
            queryClient,
            tableId,
            effect.recordId,
            effect.fieldId,
            effect.value,
            effect.version,
          );
          if (
            effect.opId !== undefined &&
            ownOps.current.delete(effect.opId) &&
            effect.overwritten === true
          ) {
            setConflict("已覆盖他人同时提交的修改");
            setFeedbackSeq((current) => current + 1);
          }
          return;
        }
        case "acknowledged": {
          const entry = pending.current.get(effect.opId);
          if (entry === undefined) return;
          clearTimeout(entry.timer);
          pending.current.delete(effect.opId);
          entry.resolve({ ok: true });
          return;
        }
        case "conflict": {
          applyCellToPages(
            queryClient,
            tableId,
            effect.recordId,
            effect.fieldId,
            effect.currentValue,
            effect.currentVersion,
          );
          const reason =
            effect.reason === "record_deleted"
              ? "记录已被删除，已从当前页移除"
              : "记录已被他人修改，已显示服务端值";
          for (const [opId, entry] of pending.current) {
            if (entry.recordId !== effect.recordId || entry.fieldId !== effect.fieldId) continue;
            clearTimeout(entry.timer);
            pending.current.delete(opId);
            ownOps.current.delete(opId);
            entry.resolve({ ok: false, reason });
          }
          setConflict(reason);
          setFeedbackSeq((current) => current + 1);
          return;
        }
        case "error": {
          if (effect.opId === undefined) return;
          const entry = pending.current.get(effect.opId);
          if (entry === undefined) return;
          clearTimeout(entry.timer);
          pending.current.delete(effect.opId);
          ownOps.current.delete(effect.opId);
          entry.resolve({ ok: false, reason: effect.message });
          report(effect.message);
          return;
        }
        case "record-deleted": {
          removeRecordFromPages(queryClient, tableId, effect.recordId);
          void invalidateRecords(queryClient, tableId);
          return;
        }
        case "record-restored":
          void invalidateRecords(queryClient, tableId);
          return;
        case "snapshot":
          // 快照是整页事实：分块收完重取一次，不把快照行与当前页逐条拼。
          if (effect.done) void invalidateRecords(queryClient, tableId);
          return;
        default:
          return;
      }
    });
  }, [queryClient, report, subscribe, tableId]);

  // 卸载或换表：在飞的确认按失败结算，别让编辑会话停在提交态。
  useEffect(() => {
    const pendingWrites = pending.current;
    const submittedOps = ownOps.current;
    return () => {
      for (const entry of pendingWrites.values()) {
        clearTimeout(entry.timer);
        entry.resolve({ ok: false, reason: "连接已关闭" });
      }
      pendingWrites.clear();
      submittedOps.clear();
    };
  }, [tableId]);

  const writeCell = useCallback(
    async (
      recordId: string,
      version: number | undefined,
      fieldId: string,
      value: unknown,
    ): Promise<CellCommitResult> => {
      if (!realtime || bridge === null || version === undefined) {
        return rest.writeCell(recordId, version, fieldId, value);
      }
      const submitted = bridge.submit({ recordId, fieldId, value, baseVersion: version });
      if (!submitted.accepted) {
        // 单帧过大或待发队列已满：协同这条路走不通，退回 REST，不让这次编辑丢掉。
        return rest.writeCell(recordId, version, fieldId, value);
      }
      const opId = submitted.pending.opId;
      setConflict(null);
      setError(null);
      // 本地先显示草稿；服务端值在 op_applied / conflict 到达时覆盖。
      applyCellToPages(queryClient, tableId, recordId, fieldId, value, undefined, false);
      ownOps.current.add(opId);

      return new Promise<CellCommitResult>((resolve) => {
        const timer = setTimeout(() => {
          if (!pending.current.has(opId)) return;
          pending.current.delete(opId);
          bridge.abandon(opId);
          // 服务端可能已经生效：重取对齐，不留下「看起来没写过」的假象。
          void invalidateRecords(queryClient, tableId);
          report("协同确认超时，已重新载入当前页");
          resolve({ ok: false, reason: "协同确认超时，已重新载入当前页" });
        }, ACK_TIMEOUT_MS);
        pending.current.set(opId, { resolve, timer, recordId, fieldId });
      });
    },
    [bridge, queryClient, realtime, report, rest, tableId],
  );

  return {
    ...rest,
    writeCell,
    conflict: rest.conflict ?? conflict,
    error: rest.error ?? error,
    feedbackSeq: rest.feedbackSeq + feedbackSeq,
    mode: realtime ? "realtime" : "rest",
    collabStatus: connection.status,
  };
}
