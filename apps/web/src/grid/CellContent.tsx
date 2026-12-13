import { fieldRegistry } from "./fields/registry";
import type { CellViewField } from "./types";

// 渲染器只接收「字段 + 原始值」：字段类型决定怎么渲染（注册表分派），它不知道自己在第几行第几列，
// 将来做卡片视图时可以原样复用（docs/adr/0008 的约束）。
export function CellContent({ field, value }: { field: CellViewField; value: unknown }) {
  return <>{fieldRegistry.get(field.type).render(value, field)}</>;
}
