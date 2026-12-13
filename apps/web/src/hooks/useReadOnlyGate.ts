/**
 * 整表只读门（票 ui-foundation-14 第 2 条）：写入类 hook 共用的「403 之后本表转只读」记忆。
 *
 * `readOnlyCache` 是唯一事实来源；这里把「订阅、随会话结束清空、记住降级」收成一条门，
 * 单格写入、批量粘贴、记录新建/删除不再各自拼 useSyncExternalStore + onSessionEnded。
 * 可写性未知时 reason 为 null（按可写处理，docs/adr/0010）。
 */
import { useCallback, useEffect, useSyncExternalStore } from "react";

import {
  clearReadOnlyReasons,
  readOnlyReasonOf,
  rememberReadOnly,
  subscribeReadOnlyReasons,
} from "@/hooks/readOnlyCache";
import { onSessionEnded } from "@/lib/session";

export interface ReadOnlyGate {
  /** 本表已因服务端拒绝转只读的原因；可写性未知时为 null。 */
  reason: string | null;
  /** 服务端拒绝写入后记住降级：同一张表之后的写入不再发出。 */
  remember: (reason: string) => void;
}

export function useReadOnlyGate(tableId: string): ReadOnlyGate {
  const reason = useSyncExternalStore(
    subscribeReadOnlyReasons,
    useCallback(() => readOnlyReasonOf(tableId), [tableId]),
  );
  // 会话结束后换的是身份：上一个身份的降级不能继续压在这张表上。
  useEffect(() => onSessionEnded(clearReadOnlyReasons), []);
  const remember = useCallback((message: string) => rememberReadOnly(tableId, message), [tableId]);
  return { reason, remember };
}
