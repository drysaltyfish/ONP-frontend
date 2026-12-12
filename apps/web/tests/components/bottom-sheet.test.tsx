import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import { BottomSheet } from "@/features/records/BottomSheet";

/** 受控夹具：与 ViewConfigSheet 一样由调用方拿开关与回位目标。 */
function Harness({ returnFocusTo }: { returnFocusTo: HTMLElement | null }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        打开
      </button>
      <BottomSheet open={open} onOpenChange={setOpen} title="详情" returnFocusTo={returnFocusTo}>
        <p>内容</p>
      </BottomSheet>
    </>
  );
}

describe("底部弹层的焦点回位", () => {
  it("有回位目标时接管回位：关闭后焦点落在目标上", async () => {
    const target = document.createElement("button");
    target.textContent = "锚点";
    document.body.append(target);
    try {
      render(<Harness returnFocusTo={target} />);
      fireEvent.click(screen.getByRole("button", { name: "打开" }));
      const dialog = await screen.findByRole("dialog");

      fireEvent.keyDown(dialog, { key: "Escape" });
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).toBeNull();
      });
      await waitFor(() => {
        expect(target).toHaveFocus();
      });
    } finally {
      target.remove();
    }
  });

  it("没有回位目标时接管不了也不留人：焦点不会停在已关闭的弹层里", async () => {
    render(<Harness returnFocusTo={null} />);
    fireEvent.click(screen.getByRole("button", { name: "打开" }));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => {
      expect(dialog.contains(document.activeElement)).toBe(true);
    });

    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    // 弹层已卸载：焦点不能指向被移除的节点（此时由浏览器/生成件决定落点）。
    expect(dialog.isConnected).toBe(false);
    expect(dialog.contains(document.activeElement)).toBe(false);
  });
});
