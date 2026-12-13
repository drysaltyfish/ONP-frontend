import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useRecordsPositions } from "@/hooks/recordsPositions";

describe("分页位置账本", () => {
  it("同一网格同一形状内保留位置；换网格或换形状回到第一页", () => {
    const { result, rerender } = renderHook(
      (props: { scope: string; revision: string }) => useRecordsPositions(props),
      { initialProps: { scope: "view:v-1", revision: "shape-a" } },
    );

    act(() => result.current.append({ kind: "offset", offset: 50 }));
    expect(result.current.positions).toEqual([
      { kind: "offset", offset: 0 },
      { kind: "offset", offset: 50 },
    ]);

    rerender({ scope: "view:v-2", revision: "shape-a" });
    expect(result.current.positions).toEqual([{ kind: "offset", offset: 0 }]);

    act(() => result.current.append({ kind: "offset", offset: 50 }));
    rerender({ scope: "view:v-2", revision: "shape-b" });
    expect(result.current.positions).toEqual([{ kind: "offset", offset: 0 }]);
  });

  it("累积页不重复追加：同一偏移或同一游标只留一份", () => {
    const { result } = renderHook(() =>
      useRecordsPositions({ scope: "view:v-1", revision: "shape-a" }),
    );

    act(() => result.current.append({ kind: "offset", offset: 50 }));
    act(() => result.current.append({ kind: "offset", offset: 50 }));
    expect(result.current.positions).toHaveLength(2);

    act(() => result.current.append({ kind: "cursor", cursor: "c-1" }));
    act(() => result.current.append({ kind: "cursor", cursor: "c-1" }));
    expect(result.current.positions.at(-1)).toEqual({ kind: "cursor", cursor: "c-1" });
    expect(result.current.positions).toHaveLength(3);
  });

  it("当前页模式：replace 把账本收成单个位置", () => {
    const { result } = renderHook(() => useRecordsPositions({ scope: "table:t-1", revision: "" }));

    act(() => result.current.append({ kind: "offset", offset: 50 }));
    act(() => result.current.replace({ kind: "cursor", cursor: "c-2" }));

    expect(result.current.positions).toEqual([{ kind: "cursor", cursor: "c-2" }]);
    expect(result.current.position).toEqual({ kind: "cursor", cursor: "c-2" });
  });
});
