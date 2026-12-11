import type { CellViewField, CellViewRecord, FieldKind } from "../types";

/**
 * DTO 占位：网格接口还没进生成类型（packages/api-types 暂未覆盖表格）。
 * 接入时用生成类型替换这里的声明，映射方向与只读原因的搬运方式不变。
 */
export interface GridFieldDto {
  id: string;
  name: string;
  kind: FieldKind;
  options: string[];
  read_only_reason?: string;
}

export interface GridRecordDto {
  id: string;
  values: Record<string, string>;
  row_read_only_reason?: string;
}

export function toViewFields(dtos: GridFieldDto[]): CellViewField[] {
  return dtos.map((dto) => {
    const field: CellViewField = {
      id: dto.id,
      name: dto.name,
      kind: dto.kind,
      options: [...dto.options],
    };
    if (dto.read_only_reason !== undefined) field.readOnlyReason = dto.read_only_reason;
    return field;
  });
}

export function toViewRecords(dtos: GridRecordDto[]): CellViewRecord[] {
  return dtos.map((dto) => {
    const record: CellViewRecord = { id: dto.id, values: { ...dto.values } };
    if (dto.row_read_only_reason !== undefined) {
      record.rowReadOnlyReason = dto.row_read_only_reason;
    }
    return record;
  });
}
