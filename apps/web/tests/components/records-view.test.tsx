import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Toaster } from "@/components/ui/sonner";
import { RecordsView, type RecordsViewProps } from "@/features/records/RecordsView";

function props(overrides: Partial<RecordsViewProps> = {}): RecordsViewProps {
  return {
    fields: [],
    records: [],
    loading: false,
    error: null,
    empty: false,
    readOnlyReason: null,
    conflict: null,
    writeError: null,
    canEnableWrite: false,
    onEnableWrite: () => {},
    onRetry: () => {},
    onNextPage: () => {},
    hasNext: false,
    onCellCommit: () => {},
    onCreateRecord: () => {},
    onImport: () => {},
    emptyHint: null,
    ...overrides,
  };
}

afterEach(() => {
  // sonner 的 Toast 状态是模块级的，用例之间要清掉，否则上一条会渗进下一条。
  toast.dismiss();
});

describe("RecordsView", () => {
  it("写入冲突走 Toast 并说明后果，页面不再留常驻冲突块", async () => {
    render(
      <>
        <RecordsView
          {...props({
            conflict: "版本已过期",
            fields: [{ id: "title", name: "标题", kind: "text", options: [] }],
            records: [{ id: "rec-1", values: { title: "第一条" } }],
          })}
        />
        <Toaster theme="light" />
      </>,
    );

    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("已重新载入当前页");

    await waitFor(() => {
      expect(screen.getByText("写入冲突：版本已过期，已重新载入当前页")).toBeInTheDocument();
    });
    // 一次性事件不再占页面：原实现这里是常驻的 role=alert 块。
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("写入失败同样走 Toast 说明后果", async () => {
    render(
      <>
        <RecordsView
          {...props({
            writeError: "网络中断",
            fields: [{ id: "title", name: "标题", kind: "text", options: [] }],
            records: [{ id: "rec-1", values: { title: "第一条" } }],
          })}
        />
        <Toaster theme="light" />
      </>,
    );

    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("已重新载入当前页");
    await waitFor(() => {
      expect(screen.getByText("写入失败：网络中断，已重新载入当前页")).toBeInTheDocument();
    });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("加载态给骨架（忙碌状态），不渲染网格", () => {
    render(<RecordsView {...props({ loading: true })} />);

    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(status).toHaveTextContent("加载中");
    expect(screen.queryByRole("grid")).toBeNull();
  });

  it("错误态显示原因并可重试", () => {
    const onRetry = vi.fn<() => void>();
    render(<RecordsView {...props({ error: "请求失败（HTTP 502）", onRetry })} />);
    expect(screen.getByRole("alert")).toHaveTextContent("请求失败（HTTP 502）");
    fireEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("grid")).toBeNull();
  });

  it("空态显示标题与「新建记录 / 导入」入口，不渲染网格", () => {
    render(<RecordsView {...props({ empty: true })} />);
    expect(screen.getByText("没有记录")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "新建记录" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "导入" })).toBeInTheDocument();
    expect(screen.queryByRole("grid")).toBeNull();
    // 原契约仍然成立：空态不是加载态，也不是错误态。
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("空态入口把事件交给页面：页面只回提示，不发请求", () => {
    const onCreateRecord = vi.fn<() => void>();
    const onImport = vi.fn<() => void>();
    render(
      <RecordsView
        {...props({
          empty: true,
          onCreateRecord,
          onImport,
          emptyHint: "新建记录尚未接入后端",
        })}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "新建记录" }));
    fireEvent.click(screen.getByRole("button", { name: "导入" }));

    expect(onCreateRecord).toHaveBeenCalledTimes(1);
    expect(onImport).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent("新建记录尚未接入后端");
  });

  it("只读原因进入提示，且单元格带 aria-readonly", () => {
    const reason = "可写性未下发（G1）：暂按只读";
    render(
      <RecordsView
        {...props({
          readOnlyReason: reason,
          fields: [
            { id: "title", name: "标题", kind: "text", options: [], readOnlyReason: reason },
          ],
          records: [{ id: "rec-1", values: { title: "第一条" } }],
        })}
      />,
    );
    // 提示条与单元格的可读描述各有一份原因，按角色定位提示条本身。
    expect(screen.getByRole("status")).toHaveTextContent(reason);
    expect(screen.getByRole("gridcell")).toHaveAttribute("aria-readonly", "true");
  });
});
