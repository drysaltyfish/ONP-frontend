import { MOCK_GRID_FIXTURE } from "../../../tests/fixtures/grid";
import type { CellViewField, CellViewRecord } from "../types";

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

export const MOCK_FIELDS: CellViewField[] = MOCK_GRID_FIXTURE.fields;

export function createMockRecords(
  count: number,
  seed: number = MOCK_GRID_FIXTURE.seed,
): CellViewRecord[] {
  const random = mulberry32(seed);
  const records: CellViewRecord[] = [];
  for (let index = 0; index < count; index += 1) {
    const status =
      MOCK_GRID_FIXTURE.statuses[Math.floor(random() * MOCK_GRID_FIXTURE.statuses.length)] ??
      "待开始";
    const month = 1 + Math.floor(random() * 12);
    const day = 1 + Math.floor(random() * 28);
    const monthText = String(month).padStart(2, "0");
    const dayText = String(day).padStart(2, "0");
    const title = MOCK_GRID_FIXTURE.titles[index % MOCK_GRID_FIXTURE.titles.length] ?? "任务";
    records.push({
      id: "rec-" + String(index + 1).padStart(5, "0"),
      values: {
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

export interface MockGrid {
  fields: CellViewField[];
  records: CellViewRecord[];
}

export function createMockGrid(count: number, seed?: number): MockGrid {
  return { fields: MOCK_FIELDS, records: createMockRecords(count, seed) };
}
