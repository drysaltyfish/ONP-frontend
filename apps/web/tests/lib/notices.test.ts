import { describe, expect, it } from "vitest";

import { columnNotice, writeNoticeOf, writeNoticeMessage } from "@/lib/notices";

describe("一次性提示", () => {
  it("写入事件把原因与后果写成一条提示", () => {
    expect(writeNoticeMessage({ seq: 1, kind: "conflict", message: "版本已过期" })).toBe(
      "写入冲突：版本已过期，已重新载入当前页",
    );
    expect(writeNoticeMessage({ seq: 1, kind: "error", message: "网络中断" })).toBe(
      "写入失败：网络中断，已重新载入当前页",
    );
    expect(writeNoticeMessage({ seq: 1, kind: "forbidden", message: "字段不可写" })).toBe(
      "写入被拒绝：字段不可写，本表已转为只读",
    );
    expect(
      writeNoticeMessage({ seq: 1, kind: "overwritten", message: "已覆盖他人同时提交的修改" }),
    ).toBe("已覆盖他人同时提交的修改");
    expect(
      writeNoticeMessage({ seq: 1, kind: "timeout", message: "协同确认超时，已重新载入当前页" }),
    ).toBe("写入失败：协同确认超时，已重新载入当前页");
  });

  it("事件保留来源与序号，展示壳据此去重", () => {
    expect(writeNoticeOf({ seq: 7, kind: "conflict", message: "版本已过期" })).toEqual({
      source: "write",
      seq: 7,
      message: "写入冲突：版本已过期，已重新载入当前页",
    });
    expect(columnNotice(3, "网络中断")).toEqual({
      source: "column",
      seq: 3,
      message: "列设置未保存：网络中断，已恢复上一次设置",
    });
  });
});
