/**
 * 记录页测试的写入替身：页面只读这几个字段，统一在这里维护。
 * 用动态 import 在 vi.mock 工厂里取，避开 Vitest 的 hoist 初始化顺序。
 */
import type { CellWriteState } from "@/hooks/useCellWrite";

export function cellWrite(overrides: Partial<CellWriteState> = {}): CellWriteState {
  return {
    writeCell: async () => ({ ok: true }),
    mode: "rest",
    readOnlyReason: null,
    feedback: null,
    notice: null,
    beginText: () => {},
    endText: () => {},
    ...overrides,
  };
}

export function cellWriteMock(overrides: Partial<CellWriteState> = {}) {
  return { useCellWrite: () => cellWrite(overrides) };
}
