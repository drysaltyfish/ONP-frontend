/**
 * 单格写入的唯一入口（候选 1）：REST 与协同是同一条写入通道后面的两个适配器。
 *
 * 连接可承载实时写入时提交协同 op 并等确认；未就绪、被拒或确认超时退回 REST（PATCH + version）。
 * 冲突 / 覆盖 / 失败 / 降级 / 超时由 CellCommitChannel 结算成同一个事件，页面不再拼两份状态。
 * 网格接缝仍是 CellCommitResult（grid/types.ts）：被拒原因回给编辑会话，草稿不丢。
 */
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";

import { CellCommitChannel, type CellFeedback } from "@/hooks/collab/cellChannel";
import { applyCollabEffect } from "@/hooks/collab/recordsCache";
import { useReadOnlyGate } from "@/hooks/useReadOnlyGate";
import type { CollabConnectionState } from "@/hooks/useCollabConnection";
import { useTransport } from "@/hooks/transport";
import type { CellCommitResult } from "@/grid/types";

export interface CellWriteState {
  writeCell: (
    recordId: string,
    version: number | undefined,
    fieldId: string,
    value: unknown,
  ) => Promise<CellCommitResult>;
  /** realtime = 提交走协同并等待确认；rest = 退回 PATCH + version。 */
  mode: "realtime" | "rest";
  /** 服务端 403 之后的整表只读原因；null 表示可写性未知（docs/adr/0010）。 */
  readOnlyReason: string | null;
  /** 最近一次一次性事件；展示壳按 seq 去重，不按文案。 */
  feedback: CellFeedback | null;
  /** 长文本合并降级的常驻说明；下一次成功提交时清空。 */
  notice: string | null;
  /** 文本编辑会话开始/结束：这段时间里持有 Y.Doc（票 m2-frontend-22）。 */
  beginText: (recordId: string, fieldId: string) => void;
  endText: (recordId: string, fieldId: string) => void;
}

/** 事件与通道实例绑定：换表后旧通道的事件不再显示，也不需要在 effect 里清 state。 */
interface ScopedFeedback {
  channel: CellCommitChannel;
  event: CellFeedback;
}

interface ScopedNotice {
  channel: CellCommitChannel;
  message: string | null;
}

export function useCellWrite(
  tableId: string,
  connection?: CollabConnectionState | null,
): CellWriteState {
  const transport = useTransport();
  const queryClient = useQueryClient();
  // 降级记在本页会话里，组件 state 不持有它（hooks/useReadOnlyGate.ts）。
  const { reason: readOnlyReason, remember } = useReadOnlyGate(tableId);
  const [feedback, setFeedback] = useState<ScopedFeedback | null>(null);
  const [notice, setNotice] = useState<ScopedNotice | null>(null);

  const bridge = connection?.bridge ?? null;
  // 补齐期间也走 REST：新写入与补回来的旧帧谁先谁后，不该由客户端猜。
  const realtime =
    connection !== undefined &&
    connection !== null &&
    connection.ready &&
    connection.sync === "ready";

  const channel = useMemo(
    () =>
      new CellCommitChannel({
        tableId,
        queryClient,
        transport,
        rememberReadOnly: remember,
      }),
    [queryClient, remember, tableId, transport],
  );

  useEffect(() => {
    const offFeedback = channel.onFeedback((event) => setFeedback({ channel, event }));
    const offNotice = channel.onNotice((message) => setNotice({ channel, message }));
    return () => {
      offFeedback();
      offNotice();
      // 卸载或换表：在飞的确认按失败结算，别让编辑会话停在提交态。
      channel.dispose();
    };
  }, [channel]);

  const subscribe = connection?.subscribe;
  useEffect(() => {
    if (subscribe === undefined) return;
    return subscribe((effect) => {
      // 缓存回写归 recordsCache；结算与提示归通道，各走各的接缝。
      applyCollabEffect(queryClient, tableId, effect);
      channel.handleEffect(effect);
    });
  }, [channel, queryClient, subscribe, tableId]);

  const writeCell = useCallback(
    (recordId: string, version: number | undefined, fieldId: string, value: unknown) =>
      channel.writeCell(
        { submitter: bridge, realtime, readOnlyReason },
        recordId,
        version,
        fieldId,
        value,
      ),
    [bridge, channel, readOnlyReason, realtime],
  );
  const beginText = useCallback(
    (recordId: string, fieldId: string) =>
      channel.beginText({ submitter: bridge, realtime, readOnlyReason }, recordId, fieldId),
    [bridge, channel, readOnlyReason, realtime],
  );
  const endText = useCallback(
    (recordId: string, fieldId: string) => channel.endText(bridge, recordId, fieldId),
    [bridge, channel],
  );

  return {
    writeCell,
    mode: realtime ? "realtime" : "rest",
    readOnlyReason,
    feedback: feedback !== null && feedback.channel === channel ? feedback.event : null,
    notice: notice !== null && notice.channel === channel ? notice.message : null,
    beginText,
    endText,
  };
}
