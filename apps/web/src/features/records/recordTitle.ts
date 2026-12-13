import type { ReactNode } from "react";

import { fieldRegistry } from "@/grid/fields/registry";
import type { CellViewField, CellViewRecord } from "@/grid/types";

/**
 * 记录标题：主字段走字段注册表的渲染投影；没有主字段时记录 id 是唯一可读标识。
 * 看板卡片、日历格子/展开列表与甘特左列/异常区共用这一份（票 m2-frontend-17），
 * 三处不再各写一遍，注册表投影只有一条路径（约定第 1 条与第 5 条）。
 */
export function recordTitle(record: CellViewRecord, primaryField: CellViewField | null): ReactNode {
  if (primaryField === null) return record.id;
  return fieldRegistry
    .get(primaryField.type)
    .render(record.values[primaryField.id] ?? null, primaryField);
}

/**
 * 记录标题的文本投影：与 recordTitle 用同一种注册表投影，供 aria-label、title 这类
 * 只接受字符串的位置使用——把渲染节点交给 String() 会得到 [object Object]。
 * 主字段值为空时退回记录 id，与渲染投影的「-」占位区分：文本位置需要可辨识的标识。
 */
export function recordTitleText(
  record: CellViewRecord,
  primaryField: CellViewField | null,
): string {
  if (primaryField === null) return record.id;
  const text = fieldRegistry
    .get(primaryField.type)
    .toText(record.values[primaryField.id] ?? null, primaryField);
  return text === "" ? record.id : text;
}
