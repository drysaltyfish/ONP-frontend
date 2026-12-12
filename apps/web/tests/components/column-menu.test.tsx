import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ColumnMenu, type ColumnMenuProps } from "@/features/records/ColumnMenu";

function props(overrides: Partial<ColumnMenuProps> = {}): ColumnMenuProps {
  return {
    fieldName: "预算",
    canHide: true,
    canShowAll: true,
    canMoveLeft: true,
    canMoveRight: true,
    busy: false,
    onHide: () => {},
    onShowAll: () => {},
    onMoveLeft: () => {},
    onMoveRight: () => {},
    ...overrides,
  };
}

async function openMenu(): Promise<void> {
  fireEvent.pointerDown(screen.getByRole("button", { name: "列操作：预算" }), { button: 0 });
  await screen.findByRole("menuitem", { name: "隐藏此列" });
}

function item(name: string): HTMLElement {
  return screen.getByRole("menuitem", { name });
}

describe("列头菜单", () => {
  it("给出隐藏、显示全部、左移、右移四个入口", async () => {
    render(<ColumnMenu {...props()} />);
    await openMenu();

    for (const name of ["隐藏此列", "显示全部列", "左移", "右移"]) {
      expect(item(name)).toBeEnabled();
    }
  });

  it("触发对应回调：隐藏、显示全部、左移、右移", async () => {
    const onHide = vi.fn<() => void>();
    const onShowAll = vi.fn<() => void>();
    const onMoveLeft = vi.fn<() => void>();
    const onMoveRight = vi.fn<() => void>();
    render(<ColumnMenu {...props({ onHide, onShowAll, onMoveLeft, onMoveRight })} />);

    await openMenu();
    fireEvent.click(item("隐藏此列"));
    expect(onHide).toHaveBeenCalledTimes(1);

    await openMenu();
    fireEvent.click(item("显示全部列"));
    expect(onShowAll).toHaveBeenCalledTimes(1);

    await openMenu();
    fireEvent.click(item("左移"));
    expect(onMoveLeft).toHaveBeenCalledTimes(1);

    await openMenu();
    fireEvent.click(item("右移"));
    expect(onMoveRight).toHaveBeenCalledTimes(1);
  });

  it("只剩这一列可见时不能隐藏（至少保留一列）", async () => {
    render(<ColumnMenu {...props({ canHide: false })} />);
    await openMenu();
    expect(item("隐藏此列")).toHaveAttribute("aria-disabled", "true");
  });

  it("没有隐藏列时「显示全部列」不可用；首列不能左移，末列不能右移", async () => {
    render(
      <ColumnMenu {...props({ canShowAll: false, canMoveLeft: false, canMoveRight: false })} />,
    );
    await openMenu();
    expect(item("显示全部列")).toHaveAttribute("aria-disabled", "true");
    expect(item("左移")).toHaveAttribute("aria-disabled", "true");
    expect(item("右移")).toHaveAttribute("aria-disabled", "true");
  });

  it("写回在飞时四个入口全部禁用", async () => {
    render(<ColumnMenu {...props({ busy: true })} />);
    await openMenu();
    for (const name of ["隐藏此列", "显示全部列", "左移", "右移"]) {
      expect(item(name)).toHaveAttribute("aria-disabled", "true");
    }
  });
});
