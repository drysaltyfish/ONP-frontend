import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RateLimiter } from "../src/throttle";

describe("RateLimiter", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("窗口内先放满令牌，其余排队到下一窗口", () => {
    const limiter = new RateLimiter(3, 1000);
    const sent: number[] = [];
    for (let index = 0; index < 5; index += 1) limiter.enqueue(() => sent.push(index));
    expect(sent).toEqual([0, 1, 2]);
    expect(limiter.pending).toBe(2);
    vi.advanceTimersByTime(1000);
    expect(sent).toEqual([0, 1, 2, 3, 4]);
    expect(limiter.pending).toBe(0);
    limiter.dispose();
  });

  it("dispose 清空队列且不再触发", () => {
    const limiter = new RateLimiter(1, 1000);
    const sent: string[] = [];
    limiter.enqueue(() => sent.push("a"));
    limiter.enqueue(() => sent.push("b"));
    limiter.dispose();
    vi.advanceTimersByTime(5000);
    expect(sent).toEqual(["a"]);
  });
});
