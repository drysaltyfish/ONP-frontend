/**
 * 剪贴板矩阵与批量写入的纯逻辑（票 m2-frontend-05）。
 *
 * 解析只做「文本 → 矩阵」：制表符分列、换行分行；Excel 复制时单元格内出现换行、
 * 制表符或双引号，会把整格用双引号包起来，并把内部的双引号写成两个（RFC 4180 的转义）。
 * 单元格内的 CRLF 统一成 \n，渲染时按一个换行处理。
 */

import { rowWriteAccess, writeAccess } from "@/grid/access";
import { FieldValueRejected, fieldRegistry } from "@/grid/fields/registry";
import type { CellViewField, CellViewRecord } from "@/grid/types";
export function parsePasteMatrix(text: string): string[][] {
  // 空剪贴板不是「一条空记录」：没有可写的行列。
  if (text === "") return [];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  // 只有单元格开头的引号才是包裹；正文里的引号是字面内容。
  let atCellStart = true;
  // 文本以换行收尾时，最后那个空行是复制产生的尾巴，不是一条记录。
  let endedWithBreak = false;
  let index = 0;
  while (index < text.length) {
    const char = text[index] ?? "";
    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 2;
          continue;
        }
        inQuotes = false;
        index += 1;
        continue;
      }
      if (char === "\r") {
        if (text[index + 1] === "\n") index += 1;
        cell += "\n";
        index += 1;
        continue;
      }
      cell += char;
      index += 1;
      continue;
    }
    if (char === '"' && atCellStart) {
      inQuotes = true;
      atCellStart = false;
      index += 1;
      continue;
    }
    if (char === "\t") {
      row.push(cell);
      cell = "";
      atCellStart = true;
      endedWithBreak = false;
      index += 1;
      continue;
    }
    if (char === "\r" || char === "\n") {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      atCellStart = true;
      endedWithBreak = true;
      index += 1;
      continue;
    }
    cell += char;
    atCellStart = false;
    endedWithBreak = false;
    index += 1;
  }
  if (!endedWithBreak || cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}
/**
 * 每请求最多携带的行数：后端 `limit.batch_size` 默认 1,000，但一次粘贴要小到能退避重试；
 * 服务端按租户下调上限时（`limit.batch_size_exceeded`）再按它返回的 limit 切（spec「写入路径与批量」）。
 */
export const PASTE_CHUNK_ROWS = 200;

/** 按固定行数切块：串行发送，块内行序保持不变。size 至少按 1 行处理，避免死循环。 */
export function chunkRows<T>(rows: readonly T[], size: number): T[][] {
  if (rows.length === 0) return [];
  const width = Math.max(1, Math.floor(size));
  const chunks: T[][] = [];
  for (let start = 0; start < rows.length; start += width) {
    chunks.push(rows.slice(start, start + width));
  }
  return chunks;
}
/** 粘贴的锚点：矩阵左上角落在哪一格（网格里当前聚焦的单元格）。 */
export interface PasteAnchor {
  row: number;
  col: number;
}

/** 一条已存在记录的更新：版本是乐观锁基线，缺版本的行不会出现在这里。 */
export interface PasteUpdate {
  /** 落到的网格行号（1 起）：失败清单与结果面板按它说话。 */
  row: number;
  recordId: string;
  version: number;
  values: Record<string, unknown>;
}

/** 一条超出当前页的新记录：新建走 batchCreate，单事务全或无。 */
export interface PasteCreate {
  row: number;
  values: Record<string, unknown>;
}

/** 被跳过的一列：只读、没有编辑形态，或当前主体不能更新这个字段。 */
export interface PasteSkippedColumn {
  fieldId: string;
  fieldName: string;
  reason: string;
}

/** 写入来源：更新是逐条独立，新建是单事务全或无（spec「写入路径与批量」）。 */
export type PasteFailureSource = "update" | "create";

/** 一条失败：整行失败时 fieldId / fieldName 为 null。 */
export interface PasteFailure {
  source: PasteFailureSource;
  row: number;
  /** 新建批次被整批拒绝（全或无）时覆盖到的最后一行；单行失败时缺省。 */
  rowTo?: number;
  fieldId: string | null;
  fieldName: string | null;
  reason: string;
}

export interface PastePlan {
  updates: PasteUpdate[];
  creates: PasteCreate[];
  skipped: PasteSkippedColumn[];
  failures: PasteFailure[];
  /** 字段 id → 名称：服务端的失败只回字段 id，结果面板要按名称说。 */
  fieldNames: Record<string, string>;
}

export interface PastePlanInput {
  /** 可见列（与网格列序一致）：矩阵从锚点列起按这个顺序铺。 */
  fields: readonly CellViewField[];
  /** 当前页的记录：锚点行及以后的行是更新目标，越界的就是新建。 */
  records: readonly CellViewRecord[];
  /** 记录 id → 版本号；batchUpdate 的乐观锁基线。 */
  versions: ReadonlyMap<string, number | undefined>;
  anchor: PasteAnchor;
  matrix: readonly (readonly string[])[];
}

/**
 * 一列能不能进请求：先看注册表有没有编辑形态（类型是唯一分派点），
 * 再看锚点这一行的写权限（can_write / fields_writable / 已知只读原因）。
 * 判定与网格渲染共用 grid/access 一个入口，页面不另拼一套规则。
 */
function columnSkipReason(record: CellViewRecord | undefined, field: CellViewField): string | null {
  const registration = fieldRegistry.get(field.type);
  if (!registration.editable) return registration.readOnlyReason ?? "字段类型没有编辑入口：只读";
  if (record === undefined) return null;
  const access = writeAccess(record, field);
  return access.writable ? null : access.reason;
}

/**
 * 矩阵 + 锚点 → 写入计划（票 m2-frontend-05）。
 *
 * 纯函数：不解析协作状态、不发请求。三条裁定在这里一次做完，换来结果面板能说清后果：
 * - 空单元格算「这一格没带值」，不进请求（粘贴不该把没复制的格清空）；
 * - 归一化失败的行整行不进请求（batchCreate 全或无，一行坏就会拖垮整批），按格记失败；
 * - 行级不可写或缺版本号的行整行记失败，其它行照常写入（不阻塞已成功的部分）。
 */
export function planPaste(input: PastePlanInput): PastePlan {
  const { fields, records, versions, anchor, matrix } = input;
  const anchorRecord = records[anchor.row];
  const width = matrix.reduce((max, row) => Math.max(max, row.length), 0);

  const columns: { field: CellViewField; index: number }[] = [];
  const skipped: PasteSkippedColumn[] = [];
  for (let offset = 0; offset < width; offset += 1) {
    const field = fields[anchor.col + offset];
    // 矩阵比网格宽：多出来的列没有落点，忽略。
    if (field === undefined) continue;
    const reason = columnSkipReason(anchorRecord, field);
    if (reason !== null) {
      skipped.push({ fieldId: field.id, fieldName: field.name, reason });
      continue;
    }
    columns.push({ field, index: offset });
  }

  const updates: PasteUpdate[] = [];
  const creates: PasteCreate[] = [];
  const failures: PasteFailure[] = [];

  matrix.forEach((cells, offset) => {
    const rowNumber = anchor.row + offset + 1;
    const record = records[anchor.row + offset];

    // 行级不可写先于逐格归一化：这一行整行都写不进去，再挑格只会给出误导性的原因。
    if (record !== undefined) {
      const access = rowWriteAccess(record);
      if (!access.writable) {
        failures.push({
          source: "update",
          row: rowNumber,
          fieldId: null,
          fieldName: null,
          reason: access.reason,
        });
        return;
      }
    }
    const source: PasteFailureSource = record === undefined ? "create" : "update";

    const values: Record<string, unknown> = {};
    const rowFailures: PasteFailure[] = [];
    for (const column of columns) {
      const text = cells[column.index];
      if (text === undefined || text === "") continue;
      try {
        values[column.field.id] = fieldRegistry
          .get(column.field.type)
          .normalize(text, column.field);
      } catch (error) {
        if (!(error instanceof FieldValueRejected)) throw error;
        rowFailures.push({
          source,
          row: rowNumber,
          fieldId: column.field.id,
          fieldName: column.field.name,
          reason: error.message,
        });
      }
    }
    if (rowFailures.length > 0) {
      failures.push(...rowFailures);
      return;
    }
    // 整行都没带值（复制了一片空行）：不更新、也不新建空记录。
    if (Object.keys(values).length === 0) return;

    if (record === undefined) {
      creates.push({ row: rowNumber, values });
      return;
    }
    const version = versions.get(record.id);
    if (version === undefined) {
      failures.push({
        source: "update",
        row: rowNumber,
        fieldId: null,
        fieldName: null,
        reason: "记录缺少版本号，无法提交",
      });
      return;
    }
    updates.push({ row: rowNumber, recordId: record.id, version, values });
  });

  return {
    updates,
    creates,
    skipped,
    failures,
    fieldNames: Object.fromEntries(columns.map((column) => [column.field.id, column.field.name])),
  };
}
