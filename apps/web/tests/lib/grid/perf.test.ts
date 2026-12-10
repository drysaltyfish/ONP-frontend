import { describe, expect, it } from "vitest";

import { percentile } from "@/lib/grid/perf";

describe("percentile", () => {
  it("空样本返回 0", () => {
    expect(percentile([], 95)).toBe(0);
  });

  it("按最近秩取分位", () => {
    const samples = [10, 20, 30, 40, 50];
    expect(percentile(samples, 50)).toBe(30);
    expect(percentile(samples, 95)).toBe(50);
  });

  it("不修改入参顺序", () => {
    const samples = [30, 10, 20];
    percentile(samples, 50);
    expect(samples).toEqual([30, 10, 20]);
  });
});
