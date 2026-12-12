import { describe, expect, it } from "vitest";

import {
  formatCheckboxCell,
  formatDateCell,
  formatDateTimeCell,
  formatLookupCell,
  formatMultiSelectCell,
  formatNumberCell,
  formatRawCell,
  formatRelationCell,
  formatSelectCell,
  formatUserCell,
  formatUserCellTitle,
} from "@/grid/format";
import type { CellViewField } from "@/grid/types";

const selectField: CellViewField = {
  id: "status",
  name: "状态",
  type: "single_select",
  options: [
    { id: "o1", name: "待开始" },
    { id: "o2", name: "已完成" },
  ],
};

describe("formatDateCell", () => {
  it("把 ISO 日期换成斜杠展示", () => {
    expect(formatDateCell("2026-03-05")).toBe("2026/03/05");
  });

  it("空值与解析不了的值原样返回", () => {
    expect(formatDateCell("")).toBe("");
    expect(formatDateCell("2026/03/05")).toBe("2026/03/05");
  });
});

describe("formatDateTimeCell", () => {
  it("换成斜杠日期并带上时间", () => {
    expect(formatDateTimeCell("2026-03-05T08:30:00Z")).toBe("2026/03/05 08:30");
  });

  it("按字段声明的时区换算，存储值是 UTC", () => {
    expect(formatDateTimeCell("2026-03-05T00:30:00Z", "Asia/Shanghai")).toBe("2026/03/05 08:30");
  });

  it("只有日期时按日期显示，认不出的时区退回 UTC 展示", () => {
    expect(formatDateTimeCell("2026-03-05")).toBe("2026/03/05");
    expect(formatDateTimeCell("2026-03-05T08:30:00Z", "Mars/Olympus")).toBe("2026/03/05 08:30");
  });
});

describe("formatSelectCell", () => {
  it("记录里存选项 ID，显示时按 ID 找到名称", () => {
    expect(formatSelectCell("o1", selectField)).toBe("待开始");
    expect(formatSelectCell("o2", selectField)).toBe("已完成");
  });

  it("未知选项 ID 显式标记，不显示成空白", () => {
    expect(formatSelectCell("opt-todo", selectField)).toBe("未知选项：opt-todo");
  });

  it("空值返回空串，交给渲染层统一成占位", () => {
    expect(formatSelectCell("", selectField)).toBe("");
  });
});

describe("formatMultiSelectCell", () => {
  it("把选项 ID 数组翻成名称列表", () => {
    expect(formatMultiSelectCell(["o1", "o2"], selectField)).toBe("待开始、已完成");
    expect(formatMultiSelectCell([], selectField)).toBe("");
  });

  it("未知 ID 逐项标记", () => {
    expect(formatMultiSelectCell(["o1", "o9"], selectField)).toBe("待开始、未知选项：o9");
  });
});

describe("formatNumberCell", () => {
  it("按字段精度补零", () => {
    expect(formatNumberCell("12.5", 2)).toBe("12.50");
    expect(formatNumberCell(12, 2)).toBe("12.00");
  });

  it("千分位分组，负数保留符号", () => {
    expect(formatNumberCell("1234567.891", 2)).toBe("1,234,567.891");
    expect(formatNumberCell("-1234.5", 2)).toBe("-1,234.50");
  });

  it("认不出的形态原样返回，空值返回空串，精度小于小数位时不截断", () => {
    expect(formatNumberCell("abc", 2)).toBe("abc");
    expect(formatNumberCell(null, 2)).toBe("");
    expect(formatNumberCell("12.50", 0)).toBe("12.50");
  });
});

describe("formatCheckboxCell", () => {
  it("布尔值显示是/否，非布尔值走原值投影", () => {
    expect(formatCheckboxCell(true)).toBe("是");
    expect(formatCheckboxCell(false)).toBe("否");
    expect(formatCheckboxCell(null)).toBe("");
  });
});

describe("formatUserCell", () => {
  const id = "3f2a9c1e-8b7d-4a5f-9e6d-1c2b3a4d5e6f";

  it("显示用户 ID 尾段，多值拼成列表", () => {
    expect(formatUserCell(id)).toBe("…3a4d5e6f");
    expect(formatUserCell([id, "short"])).toBe("…3a4d5e6f、short");
  });

  it("title 文案保留完整用户 ID", () => {
    expect(formatUserCellTitle(id)).toBe("用户 ID：" + id);
    expect(formatUserCellTitle([])).toBe("");
  });
});

describe("formatRelationCell", () => {
  it("优先显示摘要 label", () => {
    expect(formatRelationCell({ id: "rec-9", label: "客户甲", dangling: false })).toBe("客户甲");
  });

  it("悬空显示悬空，没有 label 时退回可读 ID", () => {
    expect(formatRelationCell({ id: "rec-9", label: null, dangling: true })).toBe("悬空");
    expect(formatRelationCell({ id: "rec-9", label: null, dangling: false })).toBe("rec-9");
  });

  it("多值关联拼成列表", () => {
    expect(
      formatRelationCell([
        { id: "r1", label: "甲", dangling: false },
        { id: "r2", label: "乙", dangling: false },
      ]),
    ).toBe("甲、乙");
  });
});

describe("formatLookupCell", () => {
  it("显示对端字段值，悬空显示悬空", () => {
    expect(formatLookupCell({ id: "rec-9", value: "华东", dangling: false })).toBe("华东");
    expect(formatLookupCell({ id: "rec-9", value: null, dangling: true })).toBe("悬空");
  });

  it("多值关联逐项显示", () => {
    expect(formatLookupCell([{ value: "甲" }, { value: "乙" }])).toBe("甲、乙");
  });
});

describe("formatRawCell", () => {
  it("对象取 label 或 name，其余形态给 JSON 文本，不静默丢值", () => {
    expect(formatRawCell({ label: "目标" })).toBe("目标");
    expect(formatRawCell([{ name: "合同.pdf" }])).toBe("合同.pdf");
    expect(formatRawCell({ score: 9 })).toBe('{"score":9}');
  });
});
