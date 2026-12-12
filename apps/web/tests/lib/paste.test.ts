import { describe, expect, it } from "vitest";

import type { CellViewField, CellViewRecord } from "@/grid/types";
import { chunkRows, PASTE_CHUNK_ROWS, parsePasteMatrix, planPaste } from "@/lib/paste";

/**
 * 剪贴板矩阵解析（票 m2-frontend-05）：制表符分列、换行分行，Excel 的双引号包裹
 * 让单元格内可以出现换行、制表符与转义的双引号。
 */
describe("粘贴矩阵解析", () => {
  it("制表符分列、CRLF 分行", () => {
    expect(parsePasteMatrix("a\tb\r\nc\td")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  it("单行没有换行符也是一行；末尾换行不多出一行", () => {
    expect(parsePasteMatrix("a\tb")).toEqual([["a", "b"]]);
    expect(parsePasteMatrix("a\tb\r\n")).toEqual([["a", "b"]]);
    expect(parsePasteMatrix("a\tb\n")).toEqual([["a", "b"]]);
  });

  it("双引号包裹的换行留在单元格内，CRLF 归一成 \\n", () => {
    expect(parsePasteMatrix('"a\nb"\tc\r\nd\te')).toEqual([
      ["a\nb", "c"],
      ["d", "e"],
    ]);
    expect(parsePasteMatrix('"a\r\nb"\tc')).toEqual([["a\nb", "c"]]);
  });

  it("双引号里的制表符不分列，连续两个双引号是一个字面双引号", () => {
    expect(parsePasteMatrix('"a\tb"\tc')).toEqual([["a\tb", "c"]]);
    expect(parsePasteMatrix('"他说""你好"""\tc')).toEqual([['他说"你好"', "c"]]);
  });

  it("切块：450 行按 200 行上限切成 200 / 200 / 50 三批", () => {
    const rows = Array.from({ length: 450 }, (_, index) => index);
    const chunks = chunkRows(rows, PASTE_CHUNK_ROWS);
    expect(chunks.map((chunk) => chunk.length)).toEqual([200, 200, 50]);
    expect(chunks[0]?.[0]).toBe(0);
    expect(chunks[2]?.[0]).toBe(400);
  });

  it("切块：不到一批只切一批，空输入不产生批次", () => {
    expect(chunkRows([1, 2, 3], PASTE_CHUNK_ROWS)).toEqual([[1, 2, 3]]);
    expect(chunkRows([], PASTE_CHUNK_ROWS)).toEqual([]);
  });
  it("空文本不是一条空记录", () => {
    expect(parsePasteMatrix("")).toEqual([]);
  });
});
/** 字段与记录的最小视图模型：矩阵映射只看这些形状（grid/types.ts）。 */
const TEXT: CellViewField = { id: "title", name: "标题", type: "text", options: [] };
const NUMBER: CellViewField = { id: "amount", name: "金额", type: "number", options: [] };
const AUTO: CellViewField = { id: "seq", name: "编号", type: "auto_number", options: [] };
const STATUS: CellViewField = {
  id: "status",
  name: "状态",
  type: "single_select",
  options: [{ id: "o1", name: "待开始" }],
};

const VERSIONS = new Map<string, number | undefined>([
  ["rec-1", 3],
  ["rec-2", 5],
]);

function record(id: string, extra: Partial<CellViewRecord> = {}): CellViewRecord {
  return { id, values: {}, ...extra };
}

function plan(
  fields: CellViewField[],
  records: CellViewRecord[],
  anchor: { row: number; col: number },
  matrix: string[][],
) {
  return planPaste({ fields, records, versions: VERSIONS, anchor, matrix });
}

describe("粘贴矩阵 → 写入计划", () => {
  it("从锚点列起按可见列顺序映射字段，已存在的行走更新（值是归一化后的原始值）", () => {
    const output = plan([TEXT, NUMBER], [record("rec-1")], { row: 0, col: 0 }, [
      ["标题 A", "12.50"],
    ]);

    expect(output.updates).toEqual([
      { row: 1, recordId: "rec-1", version: 3, values: { title: "标题 A", amount: "12.5" } },
    ]);
    expect(output.creates).toEqual([]);
    expect(output.failures).toEqual([]);
    expect(output.skipped).toEqual([]);
    // 服务端失败只回字段 id：计划里带一份名称，结果面板才说得出「哪一列」。
    expect(output.fieldNames).toEqual({ title: "标题", amount: "金额" });
  });

  it("锚点列决定起始字段：从锚点那一列往后铺，不回到第 1 列", () => {
    const output = plan([TEXT, NUMBER], [record("rec-1")], { row: 0, col: 1 }, [["12", "多余列"]]);

    expect(output.updates[0]?.values).toEqual({ amount: "12" });
  });

  it("超出当前页的行落到新建，行号接在锚点之后", () => {
    const output = plan([TEXT], [record("rec-1")], { row: 0, col: 0 }, [
      ["第一行"],
      ["第二行"],
      ["第三行"],
    ]);

    expect(output.updates.map((update) => update.recordId)).toEqual(["rec-1"]);
    expect(output.creates).toEqual([
      { row: 2, values: { title: "第二行" } },
      { row: 3, values: { title: "第三行" } },
    ]);
    expect(output.failures).toEqual([]);
  });

  it("只读与没有编辑形态的列跳过并计数，不进请求", () => {
    const output = plan([TEXT, AUTO], [record("rec-1")], { row: 0, col: 0 }, [["标题 A", "42"]]);

    expect(output.updates[0]?.values).toEqual({ title: "标题 A" });
    expect(output.skipped).toEqual([
      { fieldId: "seq", fieldName: "编号", reason: "自动编号由服务端分配：只读" },
    ]);
  });

  it("fields_writable 不含的列同样跳过", () => {
    const row = record("rec-1", { writableFields: new Set(["title"]) });
    const output = plan([TEXT, NUMBER], [row], { row: 0, col: 0 }, [["标题 A", "12"]]);

    expect(output.updates[0]?.values).toEqual({ title: "标题 A" });
    expect(output.skipped).toHaveLength(1);
    expect(output.skipped[0]?.fieldId).toBe("amount");
  });

  it("行级的不可写记录整行进失败清单，不发请求也不写半行", () => {
    const locked = record("rec-2", { canWrite: false });
    const output = plan([TEXT], [record("rec-1"), locked], { row: 0, col: 0 }, [
      ["第一行"],
      ["第二行"],
    ]);

    expect(output.updates.map((update) => update.recordId)).toEqual(["rec-1"]);
    expect(output.failures).toEqual([
      {
        source: "update",
        row: 2,
        fieldId: null,
        fieldName: null,
        reason: "当前主体不能更新这一行",
      },
    ]);
  });

  it("归一化被拒的整行不进请求，失败清单带落点行号、字段与原因", () => {
    const output = plan([STATUS, TEXT], [record("rec-1")], { row: 0, col: 0 }, [
      ["不在选项里", "标题 A"],
    ]);

    expect(output.updates).toEqual([]);
    expect(output.failures).toEqual([
      {
        source: "update",
        row: 1,
        fieldId: "status",
        fieldName: "状态",
        reason: "「不在选项里」不是「状态」的选项",
      },
    ]);
  });

  it("新建行上的本地归一化失败标为 create，且不拖累同一片里的更新", () => {
    const output = plan([STATUS], [record("rec-1")], { row: 0, col: 0 }, [["待开始"], ["坏选项"]]);

    expect(output.updates).toHaveLength(1);
    expect(output.updates[0]?.values).toEqual({ status: "o1" });
    expect(output.creates).toEqual([]);
    expect(output.failures).toEqual([
      {
        source: "create",
        row: 2,
        fieldId: "status",
        fieldName: "状态",
        reason: "「坏选项」不是「状态」的选项",
      },
    ]);
  });
  it("空单元格视为没带值，不进请求；超出网格宽度的列忽略", () => {
    const output = plan([TEXT, NUMBER], [record("rec-1")], { row: 0, col: 0 }, [
      ["", "7", "多余列"],
    ]);

    expect(output.updates[0]?.values).toEqual({ amount: "7" });
  });

  it("记录缺少版本号时不发更新，避免必然失败的 batchUpdate", () => {
    const output = plan([TEXT], [record("rec-9")], { row: 0, col: 0 }, [["标题 A"]]);

    expect(output.updates).toEqual([]);
    expect(output.failures[0]?.reason).toContain("版本号");
  });
});
