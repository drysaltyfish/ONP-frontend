import type { GridField, GridRecord } from "@/features/grid/types";

const SEED = 20261210;
const TITLES = ["需求评审", "接口联调", "回归测试", "数据迁移", "灰度发布", "故障复盘"];
const STATUSES = ["待开始", "进行中", "已完成", "已阻塞"];

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const MOCK_FIELDS: GridField[] = [
  { id: "title", name: "标题", kind: "text", options: [] },
  { id: "status", name: "状态", kind: "select", options: STATUSES },
  { id: "due", name: "截止日期", kind: "date", options: [] },
  { id: "note", name: "备注", kind: "text", options: [], readOnlyReason: "字段只读：无写权限" },
];

export function createMockRecords(count: number, seed: number = SEED): GridRecord[] {
  const random = mulberry32(seed);
  const records: GridRecord[] = [];
  for (let index = 0; index < count; index += 1) {
    const status = STATUSES[Math.floor(random() * STATUSES.length)] ?? "待开始";
    const month = 1 + Math.floor(random() * 12);
    const day = 1 + Math.floor(random() * 28);
    const monthText = String(month).padStart(2, "0");
    const dayText = String(day).padStart(2, "0");
    const title = TITLES[index % TITLES.length] ?? "任务";
    records.push({
      id: "rec-" + String(index + 1).padStart(5, "0"),
      cells: {
        title: title + " " + (index + 1),
        status,
        due: "2026-" + monthText + "-" + dayText,
        note: index % 7 === 0 ? "长文本格演示" : "",
      },
      rowReadOnlyReason: index % 50 === 49 ? "行写谓词不匹配：仅创建人可写" : undefined,
    });
  }
  return records;
}
