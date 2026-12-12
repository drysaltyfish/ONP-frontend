import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const routeError = vi.hoisted(() => ({ value: null as unknown }));

vi.mock("react-router", () => ({ useRouteError: () => routeError.value }));

import { messageOf, RouteError } from "@/components/common/RouteError";

describe("RouteError", () => {
  it("把渲染期异常变成可读原因与重载出口", () => {
    routeError.value = new Error("渲染期炸了");
    render(<RouteError />);

    expect(screen.getByRole("heading", { name: "页面出错了" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("渲染期炸了");
    expect(screen.getByRole("button", { name: "重新加载" })).toBeInTheDocument();
  });

  it("异常没有可读消息时给出确定的占位，而不是空字符串", () => {
    routeError.value = null;
    render(<RouteError />);

    expect(screen.getByRole("alert")).toHaveTextContent("未知错误");
  });

  it("消息提取覆盖 Error / 字符串 / 带 message 的对象", () => {
    expect(messageOf(new Error("boom"))).toBe("boom");
    expect(messageOf("plain")).toBe("plain");
    expect(messageOf({ message: "shaped" })).toBe("shaped");
    expect(messageOf(undefined)).toBe("未知错误");
  });
});
