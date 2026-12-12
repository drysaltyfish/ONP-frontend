import { describe, expect, it } from "vitest";

import { formatDateCell, formatSelectCell } from "@/grid/format";
import type { CellViewField } from "@/grid/types";

describe("formatDateCell", () => {
  it("把 ISO 日期换成斜杠展示", () => {
    expect(formatDateCell("2026-03-05")).toBe("2026/03/05");
  });

  it("空值与解析不了的值原样返回", () => {
    expect(formatDateCell("")).toBe("");
    expect(formatDateCell("2026/03/05")).toBe("2026/03/05");
  });
});

describe("formatSelectCell", () => {
  const field: CellViewField = {
    id: "status",
    name: "状态",
    type: "single_select",
    options: [{ id: "o1", name: "待开始" }],
  };

  it("已知选项原样展示", () => {
    expect(formatSelectCell("待开始", field)).toBe("待开始");
  });

  it("未知选项显式标记", () => {
    expect(formatSelectCell("已废弃", field)).toBe("未知选项：已废弃");
  });
});
