import { describe, expect, it } from "vitest";

import { newOpId } from "../src/ids";

describe("newOpId", () => {
  it("连续生成不重复且非空", () => {
    const ids = new Set(Array.from({ length: 100 }, () => newOpId()));
    expect(ids.size).toBe(100);
    for (const id of ids) expect(id.length).toBeGreaterThan(0);
  });
});
