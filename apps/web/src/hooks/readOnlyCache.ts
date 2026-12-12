/**
 * 整表只读降级的本页会话记忆（票 ui-foundation-14 第 2 条）。
 *
 * 服务端还没有下发可写性（docs/backend-gaps.md G1），整表只读只能靠「吃到 403」学到；
 * 记住它是为了同一张表不再重复吃 403，并且切表来回时降级不丢。它属于数据访问层的状态：
 * 浏览器存储依旧只在 lib/session.ts（约定第 1 条），这里只是本页内存，刷新即清空——
 * 刷新后仍会忘掉降级，真正的持久化要等服务端下发可写性。
 *
 * 键是 tableId：降级属于某一张表的数据，不能漂到别的表上（否则一张表 403 会让另一张表也编辑不了）。
 */
const reasons = new Map<string, string>();
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

/** 该表当前的整表只读原因；没有降级时为 null（可写性未知，按可写处理，docs/adr/0010）。 */
export function readOnlyReasonOf(tableId: string): string | null {
  return reasons.get(tableId) ?? null;
}

/** 记下某张表的降级；同一原因重复记录不触发订阅者。 */
export function rememberReadOnly(tableId: string, reason: string): void {
  if (reasons.get(tableId) === reason) return;
  reasons.set(tableId, reason);
  notify();
}

/** 恢复写权限（例如某次写入成功）后忘掉降级。 */
export function forgetReadOnly(tableId: string): void {
  if (!reasons.delete(tableId)) return;
  notify();
}

/** 会话结束时整批清空：换身份之后，上一个身份的降级不能继续压在这张表上。 */
export function clearReadOnlyReasons(): void {
  if (reasons.size === 0) return;
  reasons.clear();
  notify();
}

/** useSyncExternalStore 的订阅入口：返回退订函数。 */
export function subscribeReadOnlyReasons(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
