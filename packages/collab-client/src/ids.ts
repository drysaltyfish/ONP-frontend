/** 帧的关联 ID 也是 op 的幂等键；后端按「同表 + 同操作者 + 同 id」只生效一次。 */
export function newOpId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi !== undefined && typeof cryptoApi.randomUUID === "function") {
    return cryptoApi.randomUUID();
  }
  return "op-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}
