import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { StrictMode } from "react";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Toaster } from "@/components/ui/sonner";
import { RecordsView, type RecordsViewProps } from "@/features/records/RecordsView";
import type { CellCommitHandler } from "@/grid/Grid";

function props(overrides: Partial<RecordsViewProps> = {}): RecordsViewProps {
  return {
    narrow: false,
    fields: [],
    records: [],
    loading: false,
    error: null,
    empty: false,
    viewUnsupported: false,
    readOnlyReason: null,
    notices: [],
    onRetry: () => {},
    onNextPage: () => {},
    hasNext: false,
    onCellCommit: () => {},
    createFields: [],
    primaryField: null,
    onSubmitCreate: async () => ({ ok: true, recordId: "rec-new" }),
    onDeleteRecord: async () => ({ ok: true }),
    // 粘贴入口与结果面板属于票 m2-frontend-05：这批用例不覆盖它们。
    onPaste: () => {},
    pasteReport: null,
    onClosePasteReport: () => {},
    viewportHeight: 480,
    onColumnResize: () => {},
    gridKey: "tbl-1",
    // 列菜单与列配置提示属于票 m2-frontend-08：这批用例不覆盖它们，入口给空即可。
    columnMenu: null,
    views: {
      views: [],
      fields: [],
      currentId: null,
      busy: false,
      error: null,
      onRetry: () => {},
      onSelect: () => {},
      onCreate: async () => null,
      onDuplicate: () => {},
      onRename: () => {},
      onDelete: () => {},
    },
    // 本票之前没有筛选/排序面板：这批用例不覆盖它，面板入口给 null 即可。
    query: null,
    // 分组入口属于票 17 补的 W2 缺口：这批用例不覆盖它。
    group: null,
    queryRevision: "tbl-1",
    ...overrides,
  };
}

afterEach(() => {
  // sonner 的 Toast 状态是模块级的，用例之间要清掉，否则上一条会渗进下一条。
  toast.dismiss();
});

describe("RecordsView", () => {
  it("加载态给骨架（忙碌状态），不渲染网格", async () => {
    render(<RecordsView {...props({ loading: true })} />);

    // 骨架延迟显形：本机取数很快，立刻画骨架会闪（票 ui-improve 体验修复）。
    const status = await screen.findByRole("status");
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(status).toHaveTextContent("加载中");
    expect(screen.queryByRole("grid")).toBeNull();
  });

  // 这条盯的是 hook 顺序：加载 → 有数据会换渲染分支，hook 若放在提前 return 之后就会崩
  // （真机上表现为「Rendered more hooks than during the previous render」）。
  it("从加载态切到有数据不会因分支切换而崩", () => {
    const { rerender } = render(<RecordsView {...props({ loading: true })} />);

    expect(() =>
      rerender(
        <RecordsView
          {...props({
            fields: [{ id: "title", name: "标题", type: "text", options: [] }],
            records: [{ id: "rec-1", values: { title: "第一条" } }],
          })}
        />,
      ),
    ).not.toThrow();
    expect(screen.getByRole("grid")).toBeInTheDocument();
  });

  it("错误态显示原因并可重试", () => {
    const onRetry = vi.fn<() => void>();
    render(<RecordsView {...props({ error: "请求失败（HTTP 502）", onRetry })} />);
    expect(screen.getByRole("alert")).toHaveTextContent("请求失败（HTTP 502）");
    fireEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("grid")).toBeNull();
  });

  it("空态显示标题与「新建记录」入口，不渲染网格", () => {
    render(<RecordsView {...props({ empty: true })} />);
    expect(screen.getByText("没有记录")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "新建记录" })).toBeInTheDocument();
    // 导入要等后端能力（spec「Out of Scope」）：空态不再挂一个只回提示的入口。
    expect(screen.queryByRole("button", { name: "导入" })).toBeNull();
    expect(screen.queryByRole("grid")).toBeNull();
    // 原契约仍然成立：空态不是加载态，也不是错误态。
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("空态入口：新建记录打开表单", async () => {
    render(<RecordsView {...props({ empty: true })} />);

    fireEvent.click(screen.getByRole("button", { name: "新建记录" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "新建记录" })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "取消" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  it("只读降级后的空态不再给新建入口：入口只是提示，服务端仍是边界", () => {
    render(<RecordsView {...props({ empty: true, readOnlyReason: "字段不可写（服务端拒绝）" })} />);

    expect(screen.getByText("没有记录")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "新建记录" })).toBeNull();
    // 只读原因仍要有常驻说明（约定第 3 条：降级提示必须保留）。
    expect(screen.getByRole("status")).toHaveTextContent("字段不可写（服务端拒绝）");
  });

  it("403 降级后在工具栏说明原因，并把该状态作为网格的描述", () => {
    const reason = "字段不可写（服务端拒绝）";
    render(
      <RecordsView
        {...props({
          readOnlyReason: reason,
          fields: [{ id: "title", name: "标题", type: "text", options: [] }],
          records: [{ id: "rec-1", values: { title: "第一条" }, rowReadOnlyReason: reason }],
        })}
      />,
    );

    // 状态行是工具栏的一部分，网格用 aria-describedby 指向它：读屏先读状态再读格。
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent(reason);
    expect(screen.getByRole("grid")).toHaveAttribute("aria-describedby", status.id);
    // 首格是数据格；行尾还有一格操作（票 m2-frontend-04），它不带 aria-readonly。
    expect(screen.getAllByRole("gridcell")[0]).toHaveAttribute("aria-readonly", "true");
  });

  it("可写性未知时不放状态行，也不拦编辑", () => {
    render(
      <RecordsView
        {...props({
          fields: [{ id: "title", name: "标题", type: "text", options: [] }],
          records: [{ id: "rec-1", values: { title: "第一条" } }],
        })}
      />,
    );

    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByRole("grid")).not.toHaveAttribute("aria-describedby");
    expect(screen.getAllByRole("gridcell")[0]).toHaveAttribute("aria-readonly", "false");
  });

  it("写入冲突走 Toast 并说明后果，页面不再留常驻冲突块", async () => {
    render(
      <>
        <RecordsView
          {...props({
            notices: [
              {
                source: "write",
                seq: 1,
                message: "写入冲突：版本已过期，已重新载入当前页",
              },
            ],
            fields: [{ id: "title", name: "标题", type: "text", options: [] }],
            records: [{ id: "rec-1", values: { title: "第一条" } }],
          })}
        />
        <Toaster theme="light" />
      </>,
    );

    await waitFor(() => {
      expect(screen.getByText("写入冲突：版本已过期，已重新载入当前页")).toBeInTheDocument();
    });
    // 一次性事件不再占页面：不挂常驻 role=alert 块，也不另挂 sr-only output（Toast 自带活区）。
    expect(screen.queryByRole("alert")).toBeNull();
    expect(document.querySelector("output")).toBeNull();
  });

  it("写入失败同样走 Toast 说明后果", async () => {
    render(
      <>
        <RecordsView
          {...props({
            notices: [
              {
                source: "write",
                seq: 1,
                message: "写入失败：网络中断，已重新载入当前页",
              },
            ],
            fields: [{ id: "title", name: "标题", type: "text", options: [] }],
            records: [{ id: "rec-1", values: { title: "第一条" } }],
          })}
        />
        <Toaster theme="light" />
      </>,
    );

    await waitFor(() => {
      expect(screen.getByText("写入失败：网络中断，已重新载入当前页")).toBeInTheDocument();
    });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(document.querySelector("output")).toBeNull();
  });

  it("列配置写回失败走 Toast，并说清已恢复上一次设置", async () => {
    render(
      <>
        <RecordsView
          {...props({
            notices: [
              {
                source: "column",
                seq: 1,
                message: "列设置未保存：网络中断，已恢复上一次设置",
              },
            ],
            fields: [{ id: "title", name: "标题", type: "text", options: [] }],
            records: [{ id: "rec-1", values: { title: "第一条" } }],
          })}
        />
        <Toaster theme="light" />
      </>,
    );

    await waitFor(() => {
      expect(screen.getByText("列设置未保存：网络中断，已恢复上一次设置")).toBeInTheDocument();
    });
  });

  it("403 降级也给一次性 Toast 说明后果，并与工具栏的只读状态行并存", async () => {
    const reason = "字段不可写（服务端拒绝）";
    render(
      <>
        <RecordsView
          {...props({
            readOnlyReason: reason,
            notices: [
              {
                source: "write",
                seq: 1,
                message: "写入被拒绝：" + reason + "，本表已转为只读",
              },
            ],
            fields: [{ id: "title", name: "标题", type: "text", options: [] }],
            records: [{ id: "rec-1", values: { title: "第一条" }, rowReadOnlyReason: reason }],
          })}
        />
        <Toaster theme="light" />
      </>,
    );

    await waitFor(() => {
      expect(screen.getByText("写入被拒绝：" + reason + "，本表已转为只读")).toBeInTheDocument();
    });
    // 一次性事件走 Toast；常驻状态行仍然在，两者不互相替代。
    expect(screen.getByRole("status")).toHaveTextContent(reason);
  });

  it("StrictMode 重放同一个事件序号时只能提示一次", async () => {
    const reason = "字段不可写（服务端拒绝）";
    const view = (seq: number) => (
      <StrictMode>
        <RecordsView
          {...props({
            readOnlyReason: reason,
            notices: [
              {
                source: "write",
                seq,
                message: "写入被拒绝：" + reason + "，本表已转为只读",
              },
            ],
            fields: [{ id: "title", name: "标题", type: "text", options: [] }],
            records: [{ id: "rec-1", values: { title: "第一条" }, rowReadOnlyReason: reason }],
          })}
        />
        <Toaster theme="light" />
      </StrictMode>
    );

    const { rerender } = render(view(1));
    await waitFor(() => {
      expect(screen.getAllByText("写入被拒绝：" + reason + "，本表已转为只读")).toHaveLength(1);
    });

    // 同一事件序号的再次渲染不是新事件：开发态的双次 effect 同理。
    rerender(view(1));
    expect(screen.getAllByText("写入被拒绝：" + reason + "，本表已转为只读")).toHaveLength(1);
  });

  it("翻回已经降级的表不再重播拒绝提示：一次性事件靠事件序号宣告", async () => {
    const reason = "字段不可写（服务端拒绝）";
    render(
      <>
        <RecordsView
          {...props({
            readOnlyReason: reason,
            // 重新进入这张表：没有新事件，notices 为空。
            fields: [{ id: "title", name: "标题", type: "text", options: [] }],
            records: [{ id: "rec-1", values: { title: "第一条" }, rowReadOnlyReason: reason }],
          })}
        />
        <Toaster theme="light" />
      </>,
    );

    // 常驻状态行照旧说明原因，但不再假装刚刚发生了一次拒绝。
    expect(screen.getByRole("status")).toHaveTextContent(reason);
    await waitFor(() => {
      expect(screen.getByRole("grid")).toBeInTheDocument();
    });
    expect(screen.queryByText(/写入被拒绝/)).toBeNull();
  });

  it("同一文案的第二次写入事件仍然提示（按事件序号去重，不按文案）", async () => {
    const fields = [{ id: "title", name: "标题", type: "text" as const, options: [] }];
    const records = [{ id: "rec-1", values: { title: "第一条" } }];
    const view = (seq: number) => (
      <>
        <RecordsView
          {...props({
            notices: [
              {
                source: "write",
                seq,
                message: "写入冲突：版本已过期，已重新载入当前页",
              },
            ],
            fields,
            records,
          })}
        />
        <Toaster theme="light" />
      </>
    );

    const { rerender } = render(view(1));
    await waitFor(() => {
      expect(screen.getAllByText("写入冲突：版本已过期，已重新载入当前页")).toHaveLength(1);
    });

    // 同一条原因再来一次：序号变了就必须再播一次，不能被文案去重吃掉。
    rerender(view(2));
    await waitFor(() => {
      expect(screen.getAllByText("写入冲突：版本已过期，已重新载入当前页")).toHaveLength(2);
    });
  });

  it("窄屏点按单元格打开底部弹层，编辑后提交单格", async () => {
    const onCellCommit = vi.fn<CellCommitHandler>();
    render(
      <RecordsView
        {...props({
          narrow: true,
          onCellCommit,
          fields: [{ id: "title", name: "标题", type: "text", options: [] }],
          records: [{ id: "rec-1", values: { title: "第一条" } }],
        })}
      />,
    );

    fireEvent.click(screen.getByText("第一条"));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "标题" })).toBeInTheDocument();

    fireEvent.change(within(dialog).getByRole("textbox", { name: "标题 值" }), {
      target: { value: "改过的标题" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "保存" }));

    expect(onCellCommit).toHaveBeenCalledWith({
      recordId: "rec-1",
      fieldId: "title",
      value: "改过的标题",
    });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  it("桌面上单选格双击打开贴着单元格的选项下拉，点击即提交选项 ID 并回到原格", async () => {
    const onCellCommit = vi.fn<CellCommitHandler>(() => ({ ok: true }));
    render(
      <RecordsView
        {...props({
          onCellCommit,
          fields: [
            {
              id: "status",
              name: "状态",
              type: "single_select",
              options: [
                { id: "o1", name: "待开始" },
                { id: "o2", name: "进行中" },
              ],
            },
          ],
          records: [{ id: "rec-1", values: { status: "o1" } }],
        })}
      />,
    );

    fireEvent.doubleClick(screen.getByText("待开始"));
    const group = await screen.findByRole("group", { name: "状态" });
    expect(screen.queryByRole("button", { name: "保存" })).toBeNull();
    fireEvent.click(within(group).getByRole("button", { name: "进行中" }));

    expect(onCellCommit).toHaveBeenCalledWith({
      recordId: "rec-1",
      fieldId: "status",
      value: "o2",
    });
    await waitFor(() => {
      expect(screen.queryByRole("group", { name: "状态" })).toBeNull();
    });
    await waitFor(() => {
      expect(screen.getByText("待开始").closest("[data-row][data-col]")).toHaveFocus();
    });
  });

  it("桌面选项下拉失败回滚并显示原因；再次点击不带未保存的选项", async () => {
    const onCellCommit = vi
      .fn<CellCommitHandler>()
      .mockReturnValueOnce({ ok: false, reason: "禁止修改" })
      .mockReturnValueOnce({ ok: true });
    render(
      <RecordsView
        {...props({
          onCellCommit,
          fields: [
            {
              id: "tags",
              name: "标签",
              type: "multi_select",
              options: [
                { id: "o1", name: "前端" },
                { id: "o2", name: "后端" },
              ],
            },
          ],
          records: [{ id: "rec-1", values: { tags: ["o1"] } }],
        })}
      />,
    );

    fireEvent.doubleClick(screen.getByText("前端"));
    const group = await screen.findByRole("group", { name: "标签" });
    fireEvent.click(within(group).getByRole("button", { name: "后端" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("禁止修改");
    expect(within(group).getByRole("button", { name: "后端" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    fireEvent.click(within(group).getByRole("button", { name: "前端" }));
    expect(onCellCommit).toHaveBeenLastCalledWith({
      recordId: "rec-1",
      fieldId: "tags",
      value: [],
    });
  });

  it("下拉提交被服务端判为字段只读后，改为只读说明且网格同名格随即只读", async () => {
    const onCellCommit = vi.fn<CellCommitHandler>(() => ({
      ok: false,
      reason: "server-assigned fields are read-only",
      readOnlyFields: ["status"],
    }));
    render(
      <RecordsView
        {...props({
          onCellCommit,
          fields: [
            {
              id: "status",
              name: "状态",
              type: "single_select",
              options: [
                { id: "o1", name: "待开始" },
                { id: "o2", name: "进行中" },
              ],
            },
          ],
          records: [{ id: "rec-1", values: { status: "o1" } }],
        })}
      />,
    );

    fireEvent.doubleClick(screen.getByText("待开始"));
    fireEvent.click(await screen.findByRole("button", { name: "进行中" }));
    const popover = await screen.findByRole("dialog");
    expect(within(popover).getByText("服务端维护的字段不能改：只读")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "进行中" })).toBeNull();
    await waitFor(() => {
      expect(screen.getByText("待开始").closest("[data-row][data-col]")).toHaveAttribute(
        "aria-readonly",
        "true",
      );
    });
  });

  it("弹层打开期间目标记录从数据中消失：自动关闭并回到网格", async () => {
    const fields = [{ id: "title", name: "标题", type: "text", options: [] }];
    const view = render(
      <RecordsView
        {...props({
          narrow: true,
          fields,
          records: [{ id: "rec-1", values: { title: "第一条" } }],
        })}
      />,
    );
    fireEvent.click(screen.getByText("第一条"));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    view.rerender(<RecordsView {...props({ narrow: true, fields, records: [] })} />);
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    await waitFor(() => {
      expect(screen.getByRole("grid")).toHaveFocus();
    });
  });

  it("桌面上点按文本格只选中，不打开弹层", () => {
    render(
      <RecordsView
        {...props({
          fields: [{ id: "title", name: "标题", type: "text", options: [] }],
          records: [{ id: "rec-1", values: { title: "第一条" } }],
        })}
      />,
    );

    fireEvent.click(screen.getByText("第一条"));

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("窄屏弹层保存后焦点回到网格，不把焦点丢在 body 上", async () => {
    render(
      <RecordsView
        {...props({
          narrow: true,
          fields: [{ id: "title", name: "标题", type: "text", options: [] }],
          records: [{ id: "rec-1", values: { title: "第一条" } }],
        })}
      />,
    );

    fireEvent.click(screen.getByText("第一条"));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByRole("textbox", { name: "标题 值" }), {
      target: { value: "改过的标题" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "保存" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    // 按身份回位到原单元格；单元格还在时不再只回到网格容器。
    await waitFor(() => {
      expect(screen.getByText("第一条").closest("[data-row][data-col]")).toHaveFocus();
    });
  });

  it("窄屏弹层把被拒的提交结果交回弹层：留在原地、草稿不丢、显示字段原因", async () => {
    // 票 03 留下的接缝：提交结果是 CellCommitResult，失败时弹层不能关闭（票 m2-frontend-04）。
    const onCellCommit = vi.fn<CellCommitHandler>(() => ({
      ok: false,
      reason: "请求校验失败",
      fieldErrors: [{ fieldId: "title", message: "must not be blank" }],
    }));
    render(
      <RecordsView
        {...props({
          narrow: true,
          onCellCommit,
          fields: [{ id: "title", name: "标题", type: "text", options: [] }],
          records: [{ id: "rec-1", values: { title: "第一条" } }],
        })}
      />,
    );

    fireEvent.click(screen.getByText("第一条"));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByRole("textbox", { name: "标题 值" }), {
      target: { value: "改过的标题" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "保存" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("must not be blank");
    expect(within(dialog).getByRole("textbox", { name: "标题 值" })).toHaveValue("改过的标题");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("窄屏弹层把只读原因显示在容器里，不依赖悬停", async () => {
    const reason = "字段只读：无写权限";
    render(
      <RecordsView
        {...props({
          narrow: true,
          fields: [{ id: "note", name: "备注", type: "text", options: [], readOnlyReason: reason }],
          records: [{ id: "rec-1", values: { note: "不可改" } }],
        })}
      />,
    );

    fireEvent.click(screen.getByText("不可改"));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(reason)).toBeInTheDocument();
    expect(within(dialog).queryByRole("textbox")).toBeNull();
  });

  it("窄屏的只读状态留在网格上方，操作仍在视图配置抽屉里", async () => {
    const reason = "字段不可写（服务端拒绝）";
    render(
      <RecordsView
        {...props({
          narrow: true,
          readOnlyReason: reason,
          hasNext: true,
          fields: [{ id: "title", name: "标题", type: "text", options: [] }],
          records: [{ id: "rec-1", values: { title: "第一条" }, rowReadOnlyReason: reason }],
        })}
      />,
    );

    // 窄屏的工具栏仍在「视图配置」抽屉里，但只读状态不跟着藏：网格上方留一行。
    expect(screen.getByRole("status")).toHaveTextContent(reason);
    expect(screen.getByRole("grid")).toHaveAttribute(
      "aria-describedby",
      screen.getByRole("status").id,
    );
    fireEvent.click(screen.getByRole("button", { name: "视图配置" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "下一页" })).toBeEnabled();
  });
});
