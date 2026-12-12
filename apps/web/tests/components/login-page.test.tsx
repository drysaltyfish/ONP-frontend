import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LoginPage } from "@/features/auth/LoginPage";
import type { SessionState } from "@/hooks/useSession";
import { ApiError } from "@/lib/api";

const login = vi.hoisted(() => vi.fn<(username: string, password: string) => Promise<boolean>>());
const session = vi.hoisted(() => ({ current: null as unknown as SessionState }));

// 登录页只通过 useSession 取数据（约定第 1 条）：这里替换 hook，保留真实组件。
vi.mock("@/hooks/useSession", () => ({ useSession: () => session.current }));

function setup(overrides: Partial<SessionState> = {}) {
  session.current = {
    user: undefined,
    tenantId: null,
    scopes: [],
    authenticated: false,
    sessionEnded: false,
    loading: false,
    error: null,
    login,
    logout: async () => {},
    ...overrides,
  };
}

function renderLogin() {
  return render(
    <MemoryRouter>
      <LoginPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  login.mockReset();
  login.mockResolvedValue(true);
  setup();
});

describe("LoginPage", () => {
  it("是一张有名字的登录表单：标题、两个带标签的字段与提交按钮", () => {
    renderLogin();

    const form = screen.getByRole("form", { name: "登录" });
    expect(within(form).getByLabelText("用户名")).toHaveAttribute("name", "username");
    expect(within(form).getByLabelText("密码")).toHaveAttribute("type", "password");
    expect(within(form).getByRole("button", { name: "登录" })).toBeInTheDocument();
  });

  it("提交时把用户名与密码交给会话 hook", async () => {
    renderLogin();

    fireEvent.change(screen.getByLabelText("用户名"), { target: { value: "zhangsan" } });
    fireEvent.change(screen.getByLabelText("密码"), { target: { value: "secret" } });
    fireEvent.click(screen.getByRole("button", { name: "登录" }));

    await waitFor(() => {
      expect(login).toHaveBeenCalledWith("zhangsan", "secret");
    });
  });

  it("登录失败显示数据层给的原因", () => {
    setup({ error: new ApiError(401, "auth.invalid_credentials", "用户名或密码错误") });
    renderLogin();

    expect(screen.getByRole("alert")).toHaveTextContent("用户名或密码错误");
  });

  it("会话过期时给出「会话已过期」", () => {
    setup({ sessionEnded: true });
    renderLogin();

    expect(screen.getByRole("alert")).toHaveTextContent("会话已过期");
  });

  it("提交中禁用提交按钮", () => {
    setup({ loading: true });
    renderLogin();

    expect(screen.getByRole("button", { name: "登录" })).toBeDisabled();
  });
});
