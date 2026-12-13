import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useTextEditSession, type TextSessionCell } from "@/grid/useTextEditSession";

describe("文本编辑会话生命周期", () => {
  it("进入编辑开始会话，换格先结束上一格再开始下一格", () => {
    const onBegin = vi.fn<() => void>();
    const onEnd = vi.fn<() => void>();
    const { rerender, unmount } = renderHook(
      ({ active }: { active: TextSessionCell | null }) =>
        useTextEditSession(active, onBegin, onEnd),
      { initialProps: { active: null as TextSessionCell | null } },
    );

    rerender({ active: { recordId: "rec-1", fieldId: "title" } });
    expect(onBegin).toHaveBeenCalledWith("rec-1", "title");
    expect(onEnd).not.toHaveBeenCalled();

    rerender({ active: { recordId: "rec-2", fieldId: "title" } });
    expect(onEnd).toHaveBeenCalledWith("rec-1", "title");
    expect(onBegin).toHaveBeenLastCalledWith("rec-2", "title");

    rerender({ active: null });
    expect(onEnd).toHaveBeenLastCalledWith("rec-2", "title");

    unmount();
  });

  it("回调换了引用但格子没变时不重开会话", () => {
    const firstBegin = vi.fn<() => void>();
    const firstEnd = vi.fn<() => void>();
    const { rerender } = renderHook(
      ({ active, tick }: { active: TextSessionCell | null; tick: number }) => {
        const onBegin = tick === 0 ? firstBegin : vi.fn<() => void>();
        const onEnd = tick === 0 ? firstEnd : vi.fn<() => void>();
        useTextEditSession(active, onBegin, onEnd);
      },
      { initialProps: { active: { recordId: "rec-1", fieldId: "title" }, tick: 0 } },
    );

    rerender({ active: { recordId: "rec-1", fieldId: "title" }, tick: 1 });
    expect(firstBegin).toHaveBeenCalledTimes(1);
    expect(firstEnd).not.toHaveBeenCalled();
  });

  it("编辑中卸载补发一次结束，文档不跟着组件泄漏", () => {
    const onEnd = vi.fn<() => void>();
    const { unmount } = renderHook(() =>
      useTextEditSession({ recordId: "rec-1", fieldId: "title" }, undefined, onEnd),
    );

    unmount();
    expect(onEnd).toHaveBeenCalledWith("rec-1", "title");
  });
});
