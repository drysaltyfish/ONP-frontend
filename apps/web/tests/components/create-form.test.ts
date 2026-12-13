import { describe, expect, it } from "vitest";

import {
  CREATABLE_FIELD_TYPES,
  describeCreateError,
  validateInitialFields,
  validateName,
} from "@/features/workspace/createForm";
import { ApiError } from "@/lib/api";
import { MAX_NAME_LENGTH } from "@/lib/limits";
import { parseOptionNames } from "@/lib/options";

describe("建应用与建表的表单规则", () => {
  it("可建类型只列建表时真能建出来的类型", () => {
    // 后端 docs/data-model.md：4 个系统字段随建表自动生成，客户端建是 422 field.readonly；
    // 单选 / 多选要求至少一个选项，建表入口带选项编辑器（票 m2-frontend-10）；link 需要 target_table_id。
    expect(CREATABLE_FIELD_TYPES.map((option) => option.value)).toEqual([
      "text",
      "number",
      "single_select",
      "multi_select",
      "date",
      "checkbox",
      "user",
      "phone",
      "url",
      "auto_number",
    ]);
    expect(CREATABLE_FIELD_TYPES[0]?.label).toBe("文本");
    expect(CREATABLE_FIELD_TYPES[2]?.label).toBe("单选");
  });

  it("选项文本按顿号 / 逗号 / 分号 / 换行拆开，丢掉空项", () => {
    expect(parseOptionNames("待开始、已完成")).toEqual(["待开始", "已完成"]);
    expect(parseOptionNames(" 甲, 乙； 丙\n丁 ")).toEqual(["甲", "乙", "丙", "丁"]);
    expect(parseOptionNames("   ")).toEqual([]);
  });

  it("初始字段的单选 / 多选必须带选项且选项不重名", () => {
    expect(validateInitialFields([{ name: "状态", type: "single_select", options: [] }])).toBe(
      "初始字段 1 是单选或多选，至少需要一个选项",
    );
    expect(
      validateInitialFields([
        { name: "状态", type: "multi_select", options: ["待开始", " 待开始 "] },
      ]),
    ).toBe("初始字段 1 的选项重名");
    expect(
      validateInitialFields([
        { name: "状态", type: "single_select", options: ["待开始", "已完成"] },
      ]),
    ).toBeNull();
  });

  it("名称必填且不超过后端上限", () => {
    expect(validateName("")).toBe("名称不能为空");
    expect(validateName("   ")).toBe("名称不能为空");
    expect(validateName("客户管理")).toBeNull();
    expect(validateName("名".repeat(MAX_NAME_LENGTH))).toBeNull();
    expect(validateName("名".repeat(MAX_NAME_LENGTH + 1))).toBe("名称最多 100 个字符");
  });

  it("初始字段逐行校验：名称必填、不重名、不超长", () => {
    expect(validateInitialFields([])).toBeNull();
    expect(validateInitialFields([{ name: "状态" }])).toBeNull();
    expect(validateInitialFields([{ name: "状态" }, { name: "  " }])).toBe(
      "初始字段 2 的名称不能为空",
    );
    expect(validateInitialFields([{ name: "状态" }, { name: " 状态 " }])).toBe(
      "初始字段 2 的名称与第 1 个重复",
    );
    expect(validateInitialFields([{ name: "名".repeat(MAX_NAME_LENGTH + 1) }])).toBe(
      "初始字段 1 的名称最多 100 个字符",
    );
  });

  it("应用与表的冲突、限额与校验失败各有可读原因", () => {
    const conflict = new ApiError(409, "app.name_conflict", "an app with this name already exists");
    expect(describeCreateError(conflict, "app")).toEqual({
      title: "已有同名应用，换个名称再试",
      detail: null,
    });
    const tableConflict = new ApiError(409, "table.name_conflict", "a table with this name exists");
    expect(describeCreateError(tableConflict, "table").title).toBe(
      "该应用下已有同名数据表，换个名称再试",
    );
    const fieldConflict = new ApiError(409, "field.name_conflict", "field name already exists");
    expect(describeCreateError(fieldConflict, "table").title).toBe("初始字段重名，换个名称再试");
    expect(
      describeCreateError(new ApiError(409, "limit.app_count_exceeded", "app limit"), "app").title,
    ).toBe("应用数量已达当前套餐上限");
    expect(
      describeCreateError(new ApiError(409, "limit.table_count_exceeded", "table limit"), "table")
        .title,
    ).toBe("数据表数量已达当前套餐上限");
  });

  it("422 保留服务端给的字段原因，其它失败退回服务端文案", () => {
    const invalid = new ApiError(422, "validation.invalid", "name is required");
    expect(describeCreateError(invalid, "app")).toEqual({
      title: "提交内容未通过校验",
      detail: "name is required",
    });
    const forbidden = new ApiError(403, "policy.denied", "denied");
    expect(describeCreateError(forbidden, "table").title).toBe("没有创建数据表的权限");
    const broken = new ApiError(503, "unavailable", "服务暂不可用");
    expect(describeCreateError(broken, "app")).toEqual({
      title: "服务暂不可用",
      detail: null,
    });
  });
});
