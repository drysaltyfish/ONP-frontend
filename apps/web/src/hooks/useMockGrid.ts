import { useMemo } from "react";

import type { GridField, GridRecord } from "@/features/grid/types";
import { createMockRecords, MOCK_FIELDS } from "@/lib/grid/mock";

export interface MockGrid {
  fields: GridField[];
  records: GridRecord[];
}

export function useMockGrid(count: number): MockGrid {
  return useMemo(() => ({ fields: MOCK_FIELDS, records: createMockRecords(count) }), [count]);
}
