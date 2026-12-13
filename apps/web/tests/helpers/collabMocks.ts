/**
 * 记录页测试的协同替身：页面只读这几个字段，统一在这里维护，避免每加一个状态就改九份 mock。
 * 用动态 import 在 vi.mock 工厂里取，避开 Vitest 的 hoist 初始化顺序。
 */
import type { CollabCellWriteState } from "@/hooks/useCollabCellWrite";

export function collabCellWrite(
  overrides: Partial<CollabCellWriteState> = {},
): CollabCellWriteState {
  return {
    writeCell: async () => ({ ok: true }),
    conflict: null,
    readOnlyReason: null,
    error: null,
    feedbackSeq: 0,
    pending: false,
    mode: "rest",
    collabStatus: "offline",
    notice: null,
    beginText: () => {},
    endText: () => {},
    ...overrides,
  };
}

export function collabCellWriteMock(overrides: Partial<CollabCellWriteState> = {}) {
  return { useCollabCellWrite: () => collabCellWrite(overrides) };
}
