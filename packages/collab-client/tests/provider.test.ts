import { afterEach, describe, expect, it, vi } from "vitest";

import { CollabProvider, type ProviderEvent } from "../src/provider";
import { RateLimiter } from "../src/throttle";
import { createMockServer } from "./mock-server";

function setup(limiter?: RateLimiter) {
  const server = createMockServer();
  const provider = new CollabProvider({
    transport: { send: (frame) => server.handle(frame) },
    limiter,
  });
  server.attach((raw) => provider.handleFrame(raw));
  const events: ProviderEvent[] = [];
  provider.on((event) => events.push(event));
  return { server, provider, events };
}

describe("CollabProvider", () => {
  afterEach(() => vi.useRealTimers());

  it("hello 后 ready；op 走会话并推进序号", () => {
    const { server, provider, events } = setup();
    server.connect();
    expect(events[0]).toEqual({ kind: "ready", seq: 10 });
    provider.sendOp({ record_id: "r1", field_id: "f1", base_version: 0, value: "x" });
    expect(server.received).toHaveLength(1);
    expect(provider.session.lastSeq).toBe(11);
    expect(events.some((event) => event.kind === "record")).toBe(true);
  });

  it("text_state 补齐快照，随后增量自动应用", () => {
    const { server, provider } = setup();
    server.connect();
    provider.requestText("r1", "f1");
    expect(provider.document("r1", "f1").value).toBe("");
    server.insertText("r1", "f1", "hi");
    expect(provider.document("r1", "f1").value).toBe("hi");
    server.insertText("r1", "f1", "!");
    expect(provider.document("r1", "f1").value).toBe("!hi");
  });

  it("序号空洞报 gap 并继续接受", () => {
    const { server, provider, events } = setup();
    server.connect();
    server.push({ type: "record_deleted", seq: 20, record_id: "r1", version: 2, actor_id: "u1" });
    expect(events.find((event) => event.kind === "gap")).toMatchObject({ kind: "gap", from: 11 });
    expect(provider.session.lastSeq).toBe(20);
  });

  it("resume 拉回断线期间的增量", () => {
    const { server, provider } = setup();
    server.connect();
    // 模拟断线：摘掉客户端处理器，服务端此后的写入客户端收不到。
    server.attach(() => {});
    server.insertText("r1", "f1", "a");
    server.attach((raw) => provider.handleFrame(raw));
    provider.resume();
    expect(provider.document("r1", "f1").value).toBe("a");
    expect(provider.session.lastSeq).toBe(11);
  });

  it("发送受令牌桶约束", () => {
    vi.useFakeTimers();
    const limiter = new RateLimiter(1, 1000);
    const { server, provider } = setup(limiter);
    server.connect();
    provider.sendOp({ record_id: "r1", field_id: "f1", base_version: 0, value: "a" });
    provider.sendOp({ record_id: "r1", field_id: "f2", base_version: 0, value: "b" });
    expect(server.received).toHaveLength(1);
    vi.advanceTimersByTime(1000);
    expect(server.received).toHaveLength(2);
  });
});
