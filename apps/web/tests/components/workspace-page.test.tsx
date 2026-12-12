import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TablesPage } from "@/features/workspace/TablesPage";
import { WorkspacePage } from "@/features/workspace/WorkspacePage";

// 列表页只通过 hooks 取数据（约定第 1 条）：这里替换 hooks，保留真实页面。
const emptyApps = vi.hoisted(() => ({
  apps: [] as { id: string; name: string }[],
  total: 0,
  loading: false,
  error: null,
  reload: () => {},
}));

const emptyTables = vi.hoisted(() => ({
  tables: [] as { id: string; app_id: string; name: string }[],
  total: 0,
  loading: false,
  error: null,
  reload: () => {},
}));

vi.mock("@/hooks/useApps", () => ({ useApps: () => emptyApps }));
vi.mock("@/hooks/useTables", () => ({ useTables: () => emptyTables }));

function renderAt(path: string, element: React.ReactElement) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={path} element={element} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("列表页空态", () => {
  it("应用列表为空时给标题与「新建应用」入口", () => {
    renderAt("/", <WorkspacePage />);

    expect(screen.getByText("没有应用")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "新建应用" })).toBeInTheDocument();
  });

  it("点空态入口只回提示，不发请求", () => {
    const fetchSpy = vi.fn<() => void>();
    vi.stubGlobal("fetch", fetchSpy);
    renderAt("/", <WorkspacePage />);

    fireEvent.click(screen.getByRole("button", { name: "新建应用" }));

    expect(screen.getByRole("status")).toHaveTextContent("新建应用尚未接入后端");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("表列表为空时给标题与「新建数据表」入口", () => {
    renderAt("/apps/:appId/tables", <TablesPage />);

    expect(screen.getByText("没有数据表")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "新建数据表" })).toBeInTheDocument();
  });
});
