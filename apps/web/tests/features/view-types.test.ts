import { describe, expect, it } from "vitest";

import {
  candidateFieldsOf,
  configFieldErrorOf,
  creatableViewTypes,
  validateViewConfig,
  viewFieldCandidates,
  viewRendererOf,
  viewTypeOf,
  viewTypes,
} from "@/features/records/viewTypes";
import { CalendarView } from "@/features/records/CalendarView";
import { GanttView } from "@/features/records/GanttView";
import { KanbanView } from "@/features/records/KanbanView";
import type { Field } from "@/lib/contract";

/** 一张表里会出现的字段：分组要单选，日历与甘特要日期，文本与多选不能当这两类配置。 */
const FIELDS: Field[] = [
  { id: "f-name", name: "名称", type: "text" },
  { id: "f-status", name: "状态", type: "single_select" },
  { id: "f-tags", name: "标签", type: "multi_select" },
  { id: "f-due", name: "截止", type: "date" },
  { id: "f-start", name: "开始", type: "date" },
  { id: "f-end", name: "结束", type: "date" },
];

describe("视图类型注册表", () => {
  it("四类视图各有标签、实现标记与专属配置项，表单视图不在注册表里", () => {
    expect(viewTypes.map((view) => [view.type, view.label, view.implemented])).toEqual([
      ["grid", "表格", true],
      ["kanban", "看板", true],
      ["calendar", "日历", true],
      ["gantt", "甘特", true],
    ]);
    expect(viewTypeOf("form")).toBeNull();
    expect(viewTypeOf("kanban")?.configFields.map((field) => [field.key, field.required])).toEqual([
      ["group", true],
    ]);
    // 后端看板分组接受单选与多选两种存储值，创建候选要与之对齐。
    expect(viewTypeOf("kanban")?.configFields[0]?.candidates).toEqual([
      "single_select",
      "multi_select",
    ]);
    expect(viewTypeOf("calendar")?.configFields.map((field) => field.key)).toEqual(["date_field"]);
    expect(viewTypeOf("gantt")?.configFields.map((field) => field.key)).toEqual([
      "start_field",
      "end_field",
    ]);
  });

  it("创建候选只列已实现的类型：看板、日历与甘特随票 13 / 14 / 15 打开", () => {
    expect(creatableViewTypes().map((view) => view.type)).toEqual([
      "grid",
      "kanban",
      "calendar",
      "gantt",
    ]);
  });

  it("渲染器随注册项给出：看板 / 日历 / 甘特登记专用组件，表格与未知类型不登记", () => {
    // 记录页只按注册表分派：新增视图类型时扩这里，不改页面。
    expect(viewRendererOf("kanban")).toBe(KanbanView);
    expect(viewRendererOf("calendar")).toBe(CalendarView);
    expect(viewRendererOf("gantt")).toBe(GanttView);
    // 表格由记录页的主渲染器承担（列宽、写入与选区），注册项里不登记。
    expect(viewRendererOf("grid")).toBeNull();
    expect(viewRendererOf("timeline")).toBeNull();
    expect(viewRendererOf("form")).toBeNull();
  });

  it("默认配置是每类自己的空草稿，且不共用同一个对象", () => {
    expect(viewTypeOf("grid")?.defaultConfig()).toEqual({});
    expect(viewTypeOf("kanban")?.defaultConfig()).toEqual({ group: [] });
    expect(viewTypeOf("calendar")?.defaultConfig()).toEqual({ date_field: "" });
    expect(viewTypeOf("gantt")?.defaultConfig()).toEqual({ start_field: "", end_field: "" });

    const first = viewTypeOf("kanban")?.defaultConfig();
    const second = viewTypeOf("kanban")?.defaultConfig();
    expect(first).not.toBe(second);
    first?.group?.push("f-status");
    expect(second?.group).toEqual([]);
  });
});

describe("配置字段候选", () => {
  it("看板分组给单选与多选字段", () => {
    expect(
      candidateFieldsOf(["single_select", "multi_select"], FIELDS).map((field) => field.id),
    ).toEqual(["f-status", "f-tags"]);
  });

  it("日历与甘特只给日期字段", () => {
    expect(candidateFieldsOf(["date"], FIELDS).map((field) => field.id)).toEqual([
      "f-due",
      "f-start",
      "f-end",
    ]);
  });

  it("页面传入的字段列表去掉缺 id 或名称的条目", () => {
    expect(
      viewFieldCandidates([{ id: "f-name", name: "名称", type: "text" }, { name: "无名" }]),
    ).toEqual([{ id: "f-name", name: "名称", type: "text" }]);
  });
});

describe("创建请求体", () => {
  it("表格不带配置小节", () => {
    expect(viewTypeOf("grid")?.createBody("表格", {})).toEqual({ name: "表格", type: "grid" });
  });

  it("看板把分组字段包成 group 数组", () => {
    expect(viewTypeOf("kanban")?.createBody("看板", { group: ["f-status"] })).toEqual({
      name: "看板",
      type: "kanban",
      config: { group: ["f-status"] },
    });
  });

  it("日历带单个日期字段", () => {
    expect(viewTypeOf("calendar")?.createBody("日历", { date_field: "f-due" })).toEqual({
      name: "日历",
      type: "calendar",
      config: { date_field: "f-due" },
    });
  });

  it("甘特带起止两个字段", () => {
    expect(
      viewTypeOf("gantt")?.createBody("甘特", { start_field: "f-start", end_field: "f-end" }),
    ).toEqual({
      name: "甘特",
      type: "gantt",
      config: { start_field: "f-start", end_field: "f-end" },
    });
  });
});

describe("配置的本地校验", () => {
  it("看板缺分组字段时指向分组字段", () => {
    expect(validateViewConfig("kanban", { group: [] })).toEqual([
      { key: "group", message: "分组字段不能为空" },
    ]);
  });

  it("甘特的起止不能是同一个日期字段", () => {
    expect(validateViewConfig("gantt", { start_field: "f-start", end_field: "f-start" })).toEqual([
      { key: "end_field", message: "结束日期不能与开始日期是同一字段" },
    ]);
    expect(validateViewConfig("gantt", { start_field: "f-start", end_field: "f-end" })).toEqual([]);
  });

  it("表格没有额外必填", () => {
    expect(validateViewConfig("grid", {})).toEqual([]);
  });
});

describe("服务端 422 落到具体配置项", () => {
  it("config.group 翻成看板的分组字段", () => {
    expect(
      configFieldErrorOf({ fields: [{ field: "config.group", reason: "分组字段必须是单选" }] }),
    ).toEqual({ key: "group", message: "分组字段必须是单选" });
  });

  it("日历与甘特的配置小节同样能落到表单项", () => {
    expect(configFieldErrorOf({ fields: [{ field: "config.date_field" }] })).toEqual({
      key: "date_field",
      message: "",
    });
    expect(configFieldErrorOf({ fields: [{ field: "config.end_field" }] })).toEqual({
      key: "end_field",
      message: "",
    });
  });

  it("认不出的字段名不猜归属，落到整条原因", () => {
    expect(configFieldErrorOf({ fields: [{ field: "name", reason: "名称已存在" }] })).toBeNull();
    expect(configFieldErrorOf(null)).toBeNull();
    expect(configFieldErrorOf({})).toBeNull();
  });
});
