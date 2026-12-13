import { describe, expect, it } from "vitest";

import {
  addGroupField,
  groupFieldCandidates,
  groupFromConfig,
  replaceGroupField,
  withoutGroupField,
} from "@/features/records/groupConfig";
import type { Field } from "@/lib/contract";

/**
 * 表格分组配置（票 17 补 W2 界面缺口）：候选按后端「可枚举」白名单，最多两个维度，
 * 写回的是视图 config.group 小节。期望值来自后端 docs/views.md「配置语义」，不按实现复算。
 */
const FIELDS: Field[] = [
  { id: "f-name", name: "名称", type: "text" },
  { id: "f-budget", name: "预算", type: "number" },
  { id: "f-status", name: "状态", type: "single_select" },
  { id: "f-tags", name: "标签", type: "multi_select" },
  { id: "f-due", name: "截止", type: "date" },
  { id: "f-done", name: "完成", type: "checkbox" },
  { id: "f-owner", name: "负责人", type: "user" },
  { id: "f-formula", name: "公式", type: "formula" },
  { name: "无名" },
];

describe("分组候选", () => {
  it("只列后端可枚举的类型：文本、选项、日期、复选框与人员；数值与公式不进候选", () => {
    expect(groupFieldCandidates(FIELDS).map((field) => field.id)).toEqual([
      "f-name",
      "f-status",
      "f-tags",
      "f-due",
      "f-done",
      "f-owner",
    ]);
  });

  it("已保存的分组维度只保留候选里的字段：去重、截到两个", () => {
    const candidates = groupFieldCandidates(FIELDS);
    expect(
      groupFromConfig(["f-status", "f-status", "f-budget", "f-tags", "f-due"], candidates),
    ).toEqual(["f-status", "f-tags"]);
    expect(groupFromConfig(undefined, candidates)).toEqual([]);
  });
});

describe("增删分组维度", () => {
  const candidates = groupFieldCandidates(FIELDS);

  it("追加到第二个维度；第三个、重复与不在候选里的字段都不进", () => {
    expect(addGroupField([], "f-status", candidates)).toEqual(["f-status"]);
    expect(addGroupField(["f-status"], "f-tags", candidates)).toEqual(["f-status", "f-tags"]);
    expect(addGroupField(["f-status", "f-tags"], "f-due", candidates)).toEqual([
      "f-status",
      "f-tags",
    ]);
    expect(addGroupField(["f-status"], "f-status", candidates)).toEqual(["f-status"]);
    expect(addGroupField(["f-status"], "f-budget", candidates)).toEqual(["f-status"]);
  });

  it("替换某个位置的字段；指向未知字段时原样返回", () => {
    const group = ["f-status", "f-tags"];
    expect(replaceGroupField(group, 0, "f-due", candidates)).toEqual(["f-due", "f-tags"]);
    expect(replaceGroupField(group, 1, "f-owner", candidates)).toEqual(["f-status", "f-owner"]);
    expect(replaceGroupField(group, 0, "f-budget", candidates)).toEqual(group);
    // 换成一个已在另一维的字段会让分组维度重复，服务端会 422，界面不发。
    expect(replaceGroupField(group, 0, "f-tags", candidates)).toEqual(group);
    expect(replaceGroupField(group, 5, "f-due", candidates)).toEqual(group);
  });

  it("删除某一维；清空就是空数组", () => {
    expect(withoutGroupField(["f-status", "f-tags"], 0)).toEqual(["f-tags"]);
    expect(withoutGroupField(["f-status"], 0)).toEqual([]);
    expect(withoutGroupField(["f-status"], 3)).toEqual(["f-status"]);
  });
});
