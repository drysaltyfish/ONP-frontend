import { describe, expect, it } from "vitest";

import {
  calendarBuckets,
  calendarDateField,
  calendarDetailFields,
  monthGrid,
  monthOf,
  shiftMonth,
  todayKey,
} from "@/features/records/calendar";
import type { CellViewField, CellViewRecord } from "@/grid/types";

/**
 * 月网格与日期分桶（票 m2-frontend-14）：都是纯函数，期望值按日历本身给，不从实现里反推。
 * 月网格固定 6 行 × 7 列，周一开头；分桶只认 `YYYY-MM-DD`，其余进未排期。
 */
describe("月网格", () => {
  it("2026 年 2 月：6 行 × 7 列、周一起始，首末格带出上月与下月的补位", () => {
    const days = monthGrid(2026, 2);

    expect(days).toHaveLength(42);
    expect(days[0]?.date).toBe("2026-01-26");
    expect(days[41]?.date).toBe("2026-03-08");
    expect(days.filter((day) => day.inMonth)).toHaveLength(28);
    expect(days.filter((day) => day.inMonth)[0]?.date).toBe("2026-02-01");
    expect(days.filter((day) => day.inMonth)[27]?.date).toBe("2026-02-28");
  });

  it("2024 年 2 月是闰年：29 天，首格回到 1 月 29 日、末格到 3 月 10 日", () => {
    const days = monthGrid(2024, 2);

    expect(days.filter((day) => day.inMonth)).toHaveLength(29);
    expect(days[0]?.date).toBe("2024-01-29");
    expect(days[41]?.date).toBe("2024-03-10");
    expect(days.filter((day) => day.inMonth)[28]?.date).toBe("2024-02-29");
  });

  it("12 月跨到次年 1 月：网格从 11 月末开始，尾格落在 2027 年", () => {
    const days = monthGrid(2026, 12);

    expect(days[0]?.date).toBe("2026-11-30");
    expect(days[41]?.date).toBe("2027-01-10");
    expect(days.filter((day) => day.inMonth)).toHaveLength(31);
    const nextYear = days.find((day) => day.date === "2027-01-01");
    expect(nextYear?.inMonth).toBe(false);
  });

  it("每行从周一开始：第 7 格是周日", () => {
    const days = monthGrid(2026, 2);
    for (let row = 0; row < 6; row += 1) {
      const week = days.slice(row * 7, row * 7 + 7);
      expect(new Date(week[0]!.date + "T00:00:00Z").getUTCDay()).toBe(1);
      expect(new Date(week[6]!.date + "T00:00:00Z").getUTCDay()).toBe(0);
    }
  });
});

/** 分桶的输入：日期字段声明 + 记录值（date 的存储形态是 `YYYY-MM-DD` 字符串）。 */
const DUE: CellViewField = { id: "due", name: "截止", type: "date", options: [] };
const NAME: CellViewField = { id: "name", name: "名称", type: "text", options: [] };
const OWNER: CellViewField = { id: "owner", name: "负责人", type: "text", options: [] };
const BUDGET: CellViewField = { id: "budget", name: "预算", type: "number", options: [] };
const EXTRA: CellViewField = { id: "extra", name: "备注", type: "text", options: [] };
const NOTE: CellViewField = { id: "note", name: "隐藏备注", type: "text", options: [] };

function record(id: string, values: Record<string, unknown>): CellViewRecord {
  return { id, values };
}

describe("日期字段", () => {
  it("按配置取日期字段；配置缺失或字段已被删除时返回 undefined", () => {
    expect(calendarDateField([NAME, DUE], { date_field: "due" })?.id).toBe("due");
    expect(calendarDateField([NAME, DUE], { date_field: undefined })).toBeUndefined();
    expect(calendarDateField([NAME, DUE], { date_field: "gone" })).toBeUndefined();
    expect(calendarDateField([NAME, DUE], null)).toBeUndefined();
  });
});

describe("按日期分桶", () => {
  it("同一天的两条记录落在同一个桶，日期缺失与未知格式进未排期", () => {
    const buckets = calendarBuckets(DUE, [
      record("a", { due: "2026-02-03" }),
      record("b", { due: "2026-02-03" }),
      record("c", { due: null }),
      record("d", { due: "2026/02/03" }),
    ]);

    expect(buckets.byDate.get("2026-02-03")?.map((item) => item.id)).toEqual(["a", "b"]);
    expect(buckets.unscheduled.map((item) => item.id)).toEqual(["c", "d"]);
    expect(buckets.byDate.get("2026-02-04")).toBeUndefined();
  });

  it("不是真实日期的字符串也不进任何一天（2026-02-31、非补零的 2026-2-3）", () => {
    const buckets = calendarBuckets(DUE, [
      record("bad", { due: "2026-02-31" }),
      record("short", { due: "2026-2-3" }),
      record("good", { due: "2026-12-31" }),
    ]);

    expect(buckets.byDate.get("2026-12-31")?.map((item) => item.id)).toEqual(["good"]);
    expect(buckets.unscheduled.map((item) => item.id)).toEqual(["bad", "short"]);
  });

  it("空串、数组、数字这些非日期值一律算未排期，不猜", () => {
    const buckets = calendarBuckets(DUE, [
      record("empty", { due: "" }),
      record("array", { due: ["2026-02-03"] }),
      record("number", { due: 20260203 }),
    ]);

    expect(buckets.byDate.size).toBe(0);
    expect(buckets.unscheduled.map((item) => item.id)).toEqual(["empty", "array", "number"]);
  });

  it("同一天内保持传入顺序：页序就是列表顺序，不在这里重排", () => {
    const buckets = calendarBuckets(DUE, [
      record("z", { due: "2026-02-03" }),
      record("a", { due: "2026-02-03" }),
    ]);

    expect(buckets.byDate.get("2026-02-03")?.map((item) => item.id)).toEqual(["z", "a"]);
  });
});
describe("今天与月份", () => {
  it("今天的日期键取设备本地年月日，不经 UTC（UTC 实现会把 UTC+8 的 0 点算成前一天）", () => {
    // 本地 00:05 在 UTC+8 是前一天 16:05Z；按 UTC 取分量就会跳回前一天。
    expect(todayKey(new Date(2026, 1, 3, 0, 5))).toBe("2026-02-03");
    expect(todayKey(new Date(2026, 1, 3, 23, 30))).toBe("2026-02-03");
  });

  it("日期键拆年月；月份加减跨年自动进位", () => {
    expect(monthOf("2026-02-03")).toEqual({ year: 2026, month: 2 });
    expect(shiftMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth({ year: 2026, month: 6 }, 0)).toEqual({ year: 2026, month: 6 });
  });
});
describe("展开列表的字段", () => {
  it("主字段与日期字段之外取可见顺序前 3 个；隐藏字段不进正文", () => {
    const fields = [NAME, DUE, OWNER, BUDGET, EXTRA, NOTE];
    const config = {
      date_field: "due",
      fields: [
        { field: "name" },
        { field: "due" },
        { field: "owner" },
        { field: "budget" },
        { field: "extra" },
        { field: "note", hidden: true },
      ],
    };

    expect(calendarDetailFields(fields, config, "due", "name").map((field) => field.id)).toEqual([
      "owner",
      "budget",
      "extra",
    ]);
  });

  it("没有主字段时仍按可见顺序取前 3 个，不拿日期字段凑数", () => {
    const fields = [NAME, DUE, OWNER, BUDGET, EXTRA];
    const config = {
      date_field: "due",
      fields: [{ field: "due" }, { field: "owner" }, { field: "budget" }, { field: "extra" }],
    };

    expect(calendarDetailFields(fields, config, "due", null).map((field) => field.id)).toEqual([
      "owner",
      "budget",
      "extra",
    ]);
  });
});
