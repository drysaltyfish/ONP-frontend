import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { type KanbanConfig } from "@/features/records/kanban";
import { KanbanView, type KanbanViewProps } from "@/features/records/KanbanView";
import type { CellViewField, CellViewRecord } from "@/grid/types";

/**
 * 看板视图的展示接缝（票 m2-frontend-13）：只断言分列、卡片与空态这些外部行为。
 * 分组值按存储值给（单选是选项 ID，多选是 ID 数组，空是 null / []）：
 * 看板不解释值，只把它们放进对应的列。
 */
const NAME: CellViewField = { id: "name", name: "名称", type: "text", options: [] };
const BUDGET: CellViewField = { id: "budget", name: "预算", type: "number", options: [] };
const OWNER: CellViewField = { id: "owner", name: "负责人", type: "text", options: [] };
const EXTRA: CellViewField = { id: "extra", name: "备注", type: "text", options: [] };
const STATUS: CellViewField = {
  id: "status",
  name: "状态",
  type: "single_select",
  options: [
    { id: "todo", name: "待开始" },
    { id: "doing", name: "进行中" },
    { id: "done", name: "已完成" },
  ],
};
const TAGS: CellViewField = {
  id: "tags",
  name: "标签",
  type: "multi_select",
  options: [
    { id: "front", name: "前端" },
    { id: "back", name: "后端" },
    { id: "ops", name: "运维" },
  ],
};

function record(id: string, values: Record<string, unknown>): CellViewRecord {
  return { id, values };
}

/** 4 条记录、3 个选项（已完成一列是空的）、1 条未分组：分列与计数的基准。 */
const STATUS_RECORDS: CellViewRecord[] = [
  record("r1", { name: "项目一", status: "todo", budget: "100" }),
  record("r2", { name: "项目二", status: "todo", budget: "200" }),
  record("r3", { name: "项目三", status: "doing", budget: "300" }),
  record("r4", { name: "项目四", status: null, budget: null }),
];

const STATUS_CONFIG: KanbanConfig = {
  group: ["status"],
  fields: [{ field: "name" }, { field: "status" }, { field: "budget" }],
};

function props(overrides: Partial<KanbanViewProps> = {}): KanbanViewProps {
  return {
    fields: [NAME, STATUS, BUDGET],
    records: STATUS_RECORDS,
    primaryFieldId: "name",
    config: STATUS_CONFIG,
    groupsTruncated: false,
    loading: false,
    error: null,
    hasNext: false,
    pending: false,
    onNextPage: () => {},
    onRetry: () => {},
    ...overrides,
  };
}

function column(label: string): HTMLElement {
  return screen.getByRole("region", { name: label });
}

describe("看板按分组字段分列", () => {
  it("列由选项生成（含空列），再加一列未分组；计数与卡片一致", () => {
    render(<KanbanView {...props()} />);

    // 3 个选项 + 未分组 = 4 列，顺序按字段声明的选项顺序。
    expect(
      screen.getAllByRole("region").map((region) => region.getAttribute("aria-label")),
    ).toEqual(["待开始", "进行中", "已完成", "未分组"]);

    const todo = column("待开始");
    expect(within(todo).getAllByRole("listitem")).toHaveLength(2);
    // 列头只报已加载条数：看板按本页 items 分桶，不知道全量总数（贡献摘要的 groups 不参与计数）。
    expect(within(todo).getByRole("heading", { name: /待开始/ })).toHaveTextContent("已加载 2 条");
    expect(within(todo).getByRole("heading", { name: "项目一" })).toBeInTheDocument();
    expect(within(todo).getByRole("heading", { name: "项目二" })).toBeInTheDocument();

    const doing = column("进行中");
    expect(within(doing).getAllByRole("listitem")).toHaveLength(1);
    expect(within(doing).getByRole("heading", { name: "项目三" })).toBeInTheDocument();
  });

  it("多选分组：一条记录命中两个选项时出现在两列，计数各算一次", () => {
    const records = [
      record("m1", { name: "双标签", tags: ["front", "back"] }),
      record("m2", { name: "单标签", tags: ["ops"] }),
      record("m3", { name: "无标签", tags: [] }),
    ];
    render(
      <KanbanView
        {...props({
          fields: [NAME, TAGS],
          records,
          config: { group: ["tags"], fields: [{ field: "name" }, { field: "tags" }] },
        })}
      />,
    );

    expect(within(column("前端")).getByRole("heading", { name: "双标签" })).toBeInTheDocument();
    expect(within(column("后端")).getByRole("heading", { name: "双标签" })).toBeInTheDocument();
    expect(within(column("前端")).getAllByRole("listitem")).toHaveLength(1);
    expect(within(column("后端")).getAllByRole("listitem")).toHaveLength(1);
    // 空数组与 null 一样落到未分组，不凭空出现在任何选项列。
    expect(within(column("未分组")).getByRole("heading", { name: "无标签" })).toBeInTheDocument();
    expect(within(column("运维")).getByRole("heading", { name: "单标签" })).toBeInTheDocument();
  });

  it("值为 null 的记录落在未分组列；未知选项 ID 也不丢卡片", () => {
    render(
      <KanbanView
        {...props({
          records: [
            record("u1", { name: "未填状态", status: null }),
            record("u2", { name: "旧选项", status: "removed-option" }),
          ],
        })}
      />,
    );

    const ungrouped = column("未分组");
    expect(within(ungrouped).getAllByRole("listitem")).toHaveLength(2);
    expect(within(ungrouped).getByRole("heading", { name: "未填状态" })).toBeInTheDocument();
    expect(within(ungrouped).getByRole("heading", { name: "旧选项" })).toBeInTheDocument();
  });

  it("空列仍然占一列并给出占位，不是空白", () => {
    render(<KanbanView {...props()} />);

    const done = column("已完成");
    expect(within(done).queryAllByRole("listitem")).toHaveLength(0);
    expect(within(done).getByText("-")).toBeInTheDocument();
  });
});

describe("看板卡片", () => {
  it("点卡片把记录 id 交给容器（打开这条记录的详情）", () => {
    const onOpenRecord = vi.fn<(recordId: string) => void>();
    render(<KanbanView {...props({ onOpenRecord })} />);

    // 整张卡是一个按钮：按钮名里带标题，点的是记录而不是某一格。
    fireEvent.click(within(column("待开始")).getByRole("button", { name: /项目一/ }));
    expect(onOpenRecord).toHaveBeenCalledWith("r1");
  });

  it("标题是主字段，正文按 config.fields 的可见顺序取前 3 个非分组字段", () => {
    render(
      <KanbanView
        {...props({
          fields: [NAME, STATUS, BUDGET, OWNER, EXTRA],
          config: {
            group: ["status"],
            fields: [
              { field: "name" },
              { field: "status", hidden: true },
              { field: "owner" },
              { field: "budget" },
              { field: "extra" },
            ],
          },
        })}
      />,
    );

    const card = within(column("待开始")).getAllByRole("listitem")[0]!;
    // 标题只出现一次：主字段不重复出现在正文里。
    expect(within(card).getAllByRole("heading", { name: "项目一" })).toHaveLength(1);
    expect(within(card).getByText("负责人")).toBeInTheDocument();
    expect(within(card).getByText("预算")).toBeInTheDocument();
    expect(within(card).getByText("备注")).toBeInTheDocument();
    // 隐藏的字段与分组字段都不进正文。
    expect(within(card).queryByText("状态")).toBeNull();
  });
});

describe("看板的降级与分页", () => {
  it("groups_truncated 时在列区上方给一条降级提示", () => {
    const { rerender } = render(<KanbanView {...props({ groupsTruncated: true })} />);
    expect(screen.getByRole("status")).toHaveTextContent("分组摘要已截断");
    rerender(<KanbanView {...props({ groupsTruncated: false })} />);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("有下一页时每列列脚给加载更多，点一次只发一次全局翻页", () => {
    const onNextPage = vi.fn<() => void>();
    render(<KanbanView {...props({ hasNext: true, onNextPage })} />);

    const buttons = screen.getAllByRole("button", { name: /加载更多/ });
    expect(buttons).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "加载更多（待开始）" }));
    expect(onNextPage).toHaveBeenCalledTimes(1);
  });

  it("下一页在飞时加载更多禁用，避免重复请求", () => {
    render(<KanbanView {...props({ hasNext: true, pending: true })} />);
    for (const button of screen.getAllByRole("button", { name: /加载更多/ })) {
      expect(button).toBeDisabled();
    }
  });
});

describe("看板的空态", () => {
  it("没有分组配置时给空态，不渲染列", () => {
    render(<KanbanView {...props({ config: { fields: [{ field: "name" }] } })} />);
    expect(screen.getByRole("heading", { name: "未配置分组字段" })).toBeInTheDocument();
    expect(screen.queryAllByRole("region")).toHaveLength(0);
  });

  it("0 条记录时给空态，不渲染列", () => {
    render(<KanbanView {...props({ records: [] })} />);
    expect(screen.getByRole("heading", { name: "没有记录" })).toBeInTheDocument();
    expect(screen.queryAllByRole("region")).toHaveLength(0);
  });

  it("加载中与出错各有自己的状态，不出列也不出空态", () => {
    const { rerender } = render(<KanbanView {...props({ loading: true })} />);
    expect(screen.getByText("加载中")).toBeInTheDocument();
    expect(screen.queryAllByRole("region")).toHaveLength(0);

    const onRetry = vi.fn<() => void>();
    rerender(<KanbanView {...props({ loading: false, error: "网络错误", onRetry })} />);
    expect(screen.getByText("网络错误")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
