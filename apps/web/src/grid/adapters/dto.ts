import type { Field, RecordRow } from "@/lib/contract";

import { typeReadOnlyReason } from "../fields/registry";
import type { CellViewField, CellViewRecord } from "../types";

/**
 * 契约 DTO → 单元格视图模型：网格模块的 DTO adapter（grid-kernel spec「两个 adapter 证明接缝是真的」）。
 * 生成类型的别名收在 lib/contract.ts，这里只搬运，不判断业务语义。
 *
 * 字段类型与属性（选项、精度、日期格式）原样透传给注册表；记录值是原始 JSON 值，
 * 渲染与字符串化由字段注册表负责。可写性由服务端随记录下发（can_write / fields_writable，
 * 后端 ADR-0017）：行级布尔与字段集合分别落到 CellViewRecord 上，判定在 access.ts。
 * 字段类型没有编辑形态时只读，原因来自注册表；两者都缺省时按可写处理（乐观编辑，docs/adr/0010）。
 */

export interface RecordMappingOptions {
  /**
   * 服务端拒绝写（403）之后整表只读的原因；它落在每条记录上，压过字段级原因。
   * 必填无默认值：调用方忘了传就等于悄悄丢掉降级，写不出原因时显式传 null。
   */
  readOnlyReason: string | null;
}

export interface RecordViewModel {
  fields: CellViewField[];
  records: CellViewRecord[];
  /** 记录 id → 版本号；写入的乐观锁基线，缺失时调用方按不可提交处理。 */
  versions: Map<string, number | undefined>;
}

/** 旧的视图模型夹具可能不带类型：契约里 type 必填，缺省按文本处理，等价于改造前的折叠。 */
const DEFAULT_FIELD_TYPE = "text";

/**
 * 字段 → 列。被响应裁剪的字段已经在调用方过滤；这里决定列的顺序无关，顺序由 toViewModel 统一排。
 * 选项拆成 id 与 name 两份：记录里存 ID，名称单独携带（按 ID 显示名称留给 m2-frontend-02）。
 */
function toViewField(field: Field & { id: string }): CellViewField {
  const type = field.type ?? DEFAULT_FIELD_TYPE;
  return {
    id: field.id,
    name: field.name ?? field.id,
    type,
    options: (field.options ?? []).map((option) => ({
      id: option.id ?? "",
      name: option.name ?? "",
    })),
    property: field.property,
    readOnlyReason: typeReadOnlyReason(type),
  };
}

/**
 * 一次翻译三件事：列（字段）、行（记录值）与每条记录的版本。
 * 行级只读原因（403 降级）只落在记录上，不混进单元格值；缺失值落成 null（JSON 的空），
 * 不在这里伪造空串——空串是「用户把格子清空」，与「没有这个值」是两回事。
 */
export function toViewModel(
  fields: Field[],
  records: RecordRow[],
  options: RecordMappingOptions,
): RecordViewModel {
  const omitted = new Set<string>();
  for (const record of records) {
    for (const fieldId of record.fields_omitted ?? []) omitted.add(fieldId);
  }

  const columns = fields
    .filter((field): field is Field & { id: string } => field.id !== undefined)
    .filter((field) => !omitted.has(field.id))
    .sort((left, right) => (left.position ?? 0) - (right.position ?? 0));

  const tableReason = options.readOnlyReason ?? undefined;
  const viewFields = columns.map((field) => toViewField(field));

  const viewRecords: CellViewRecord[] = records.map((record, index) => ({
    id: record.id ?? "row-" + index,
    values: Object.fromEntries(
      viewFields.map((field) => [field.id, record.data?.[field.id] ?? null]),
    ),
    rowReadOnlyReason: tableReason,
    canWrite: record.can_write,
    writableFields:
      record.fields_writable === undefined ? undefined : new Set(record.fields_writable),
  }));

  const versions = new Map<string, number | undefined>();
  for (const record of records) {
    if (record.id !== undefined) versions.set(record.id, record.version);
  }

  return { fields: viewFields, records: viewRecords, versions };
}
