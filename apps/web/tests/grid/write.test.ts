import { describe, expect, it } from "vitest";

import { cellCommitFailureOf, fieldErrorsOf, readOnlyFieldIdsOf } from "@/grid/write";

/**
 * 票 m2-frontend-03：后端写失败信封 → 网格接缝（CellCommitResult）的映射。
 * details.fields[] 有两种形态（后端 internal/platform/errs）：
 * validation.invalid 是 [{ field, reason }]，field.readonly 是字段 ID 数组。
 */

describe("写失败映射", () => {
  it("validation.invalid 的逐字段原因落到具体字段", () => {
    const failure = cellCommitFailureOf({
      code: "validation.invalid",
      message: "请求校验失败",
      details: {
        fields: [
          { field: "amount", reason: "must be a decimal number" },
          { field: "due", reason: "must be a date" },
        ],
      },
    });
    expect(failure).toEqual({
      ok: false,
      reason: "请求校验失败",
      fieldErrors: [
        { fieldId: "amount", message: "must be a decimal number" },
        { fieldId: "due", message: "must be a date" },
      ],
    });
  });

  it("field.readonly 归入字段级只读原因", () => {
    const failure = cellCommitFailureOf({
      code: "field.readonly",
      message: "server-assigned fields are read-only",
      details: { fields: ["created_time", "auto_number"] },
    });
    expect(failure).toEqual({
      ok: false,
      reason: "server-assigned fields are read-only",
      readOnlyFields: ["created_time", "auto_number"],
    });
  });

  it("没有逐字段信息时只带原因，不塞空数组", () => {
    expect(
      cellCommitFailureOf({
        code: "record.version_conflict",
        message: "版本不符",
        details: { version: 3, current_version: 4 },
      }),
    ).toEqual({ ok: false, reason: "版本不符" });
    expect(cellCommitFailureOf({ code: "field.readonly", message: "只读", details: {} })).toEqual({
      ok: false,
      reason: "只读",
    });
  });

  it("details 形状不认识时不崩，按没有逐字段信息处理", () => {
    expect(fieldErrorsOf(null)).toEqual([]);
    expect(fieldErrorsOf("nope")).toEqual([]);
    expect(fieldErrorsOf({ fields: "nope" })).toEqual([]);
    expect(fieldErrorsOf({ fields: [{ reason: "缺 field" }, { field: 3 }] })).toEqual([]);
    expect(readOnlyFieldIdsOf({ fields: ["a", 2, ""] })).toEqual(["a"]);
    expect(readOnlyFieldIdsOf(undefined)).toEqual([]);
  });
});
