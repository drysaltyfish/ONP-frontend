import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearSession,
  getAccessToken,
  getRefreshToken,
  onSessionEnded,
  setSession,
} from "@/hooks/session";

describe("会话令牌存放", () => {
  beforeEach(() => {
    clearSession();
    sessionStorage.clear();
  });

  it("access 只驻内存，refresh 进 sessionStorage", () => {
    setSession({ accessToken: "access-1", refreshToken: "refresh-1" });

    expect(getAccessToken()).toBe("access-1");
    expect(getRefreshToken()).toBe("refresh-1");
    const stored = Array.from({ length: sessionStorage.length }, (_, i) =>
      sessionStorage.getItem(sessionStorage.key(i) ?? ""),
    );
    expect(stored).toContain("refresh-1");
    expect(stored).not.toContain("access-1");
  });

  it("清理会话后两个令牌都读不到", () => {
    setSession({ accessToken: "access-1", refreshToken: "refresh-1" });

    clearSession();

    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
  });

  it("有会话时清理只发一次登出信号，没会话时不发", () => {
    const ended = vi.fn<() => void>();
    const off = onSessionEnded(ended);

    clearSession();
    expect(ended).not.toHaveBeenCalled();

    setSession({ accessToken: "access-1", refreshToken: "refresh-1" });
    clearSession();
    clearSession();
    expect(ended).toHaveBeenCalledTimes(1);

    off();
  });
});
