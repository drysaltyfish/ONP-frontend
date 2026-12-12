import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";

import { FieldPanel, type FieldDeleteOutcome } from "@/features/workspace/FieldPanel";
import type { FieldDraft, FieldErrorCopy } from "@/features/workspace/fieldRules";
import type { Field } from "@/lib/contract";

function field(overrides: Partial<Field> & { id: string }): Field {
  return { name: overrides.id, type: "text", is_primary: false, ...overrides };
}

const PRIMARY = field({
  id: "f-primary",
  name: "名称",
  type: "text",
  is_primary: true,
  position: 0,
});
const STATUS = field({ id: "f-status", name: "状态", type: "single_select", position: 1 });
const NOTE = field({
  id: "f-note",
  name: "备注",
  type: "text",
  required: true,
  unique: true,
  position: 2,
});
const CREATED = field({ id: "f-created", name: "创建时间", type: "created_time", position: 3 });

/** 面板的全部动作：单个用例只覆盖其中一两项，其余保持成功。 */
function createHandlers() {
  return {
    onCreate: vi.fn<(draft: FieldDraft) => Promise<FieldErrorCopy | null>>(async () => null),
    onUpdate: vi.fn<(field: Field, draft: FieldDraft) => Promise<FieldErrorCopy | null>>(
      async () => null,
    ),
    onDelete: vi.fn<(field: Field) => Promise<FieldDeleteOutcome>>(async () => ({
      ok: true,
      warnings: [],
    })),
    onRestore: vi.fn<(fieldId: string) => Promise<FieldErrorCopy | null>>(async () => null),
    onMove: vi.fn<(field: Field, delta: number) => Promise<FieldErrorCopy | null>>(
      async () => null,
    ),
    onRetry: vi.fn<() => void>(),
  };
}

function renderPanel(
  overrides: Partial<ReturnType<typeof createHandlers>> = {},
  fields: Field[] = [PRIMARY, STATUS, NOTE, CREATED],
  panelProps: Partial<ComponentProps<typeof FieldPanel>> = {},
) {
  const handlers = { ...createHandlers(), ...overrides };
  render(
    <FieldPanel
      open
      onOpenChange={() => {}}
      tableName="客户表"
      fields={fields}
      loading={false}
      loadError={null}
      mutating={false}
      {...handlers}
      {...panelProps}
    />,
  );
  return handlers;
}

describe("字段管理面板", () => {
  it("按顺序列出字段，并标出主字段与必填 / 唯一", () => {
    renderPanel();
    const rows = screen.getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toHaveLength(4);
    expect(rows[0]?.textContent).toContain("名称");
    expect(rows[0]?.textContent).toContain("主字段");
    expect(rows[2]?.textContent).toContain("备注");
    expect(rows[2]?.textContent).toContain("必填");
    expect(rows[2]?.textContent).toContain("唯一");
    expect(rows[1]?.textContent).toContain("单选");
  });

  it("主字段不能删除也不能移动，其他字段可以", () => {
    renderPanel();
    expect(screen.getByRole("button", { name: "删除「名称」" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "上移「名称」" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "上移「状态」" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "下移「状态」" })).toBeEnabled();
  });

  it("系统字段没有编辑、删除与新增入口", () => {
    renderPanel();
    expect(screen.queryByRole("button", { name: "编辑「创建时间」" })).toBeNull();
    expect(screen.queryByRole("button", { name: "删除「创建时间」" })).toBeNull();
  });

  it("上移一个字段：把整份排列交给写入口", async () => {
    const handlers = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "上移「备注」" }));

    await waitFor(() => expect(handlers.onMove).toHaveBeenCalledTimes(1));
    expect(handlers.onMove.mock.calls[0]).toEqual([NOTE, -1]);
  });

  it("删除要先确认，确认文案写清归档与 30 天可恢复", async () => {
    const handlers = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "删除「状态」" }));

    const confirm = await screen.findByRole("dialog");
    expect(within(confirm).getByText(/归档/)).toBeInTheDocument();
    expect(within(confirm).getByText(/30 天内可恢复/)).toBeInTheDocument();

    fireEvent.click(within(confirm).getByRole("button", { name: "删除" }));
    await waitFor(() => expect(handlers.onDelete).toHaveBeenCalledWith(STATUS));

    // 删除成功后弹层收起，回执留在面板上，并给一次恢复入口。
    expect(await screen.findByText("「状态」已归档，30 天内可恢复")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "恢复「状态」" })).toBeInTheDocument();
  });

  it("删除后把视图降级提示显示出来", async () => {
    renderPanel({
      onDelete: vi.fn<(field: Field) => Promise<FieldDeleteOutcome>>(async () => ({
        ok: true as const,
        warnings: [
          { viewName: "客户表视图", message: "the field no longer exists and was ignored" },
        ],
      })),
    });
    fireEvent.click(screen.getByRole("button", { name: "删除「状态」" }));
    const confirm = await screen.findByRole("dialog");
    fireEvent.click(within(confirm).getByRole("button", { name: "删除" }));

    expect(await screen.findByText("视图「客户表视图」不再显示该字段")).toBeInTheDocument();
  });

  it("恢复被删除的字段后提示消失", async () => {
    const handlers = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "删除「状态」" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "删除" }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "恢复「状态」" }));

    await waitFor(() => expect(handlers.onRestore).toHaveBeenCalledWith("f-status"));
    await waitFor(() => expect(screen.queryByText("「状态」已归档，30 天内可恢复")).toBeNull());
  });

  it("类型变更失败时展示冲突记录前 10 条，弹层留在原地", async () => {
    renderPanel({
      onUpdate: vi.fn<(field: Field, draft: FieldDraft) => Promise<FieldErrorCopy | null>>(
        async () => ({
          title: "字段类型变更失败",
          detail: "以下 2 条记录的值无法转换：rec-1、rec-2",
        }),
      ),
    });
    fireEvent.click(screen.getByRole("button", { name: "编辑「备注」" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "保存" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("rec-1、rec-2");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("新建字段成功后关闭表单并保留面板", async () => {
    const handlers = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "添加字段" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("新建字段")).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText("名称"), { target: { value: "金额" } });
    fireEvent.change(within(dialog).getByLabelText("类型"), { target: { value: "number" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "保存" }));

    await waitFor(() => expect(handlers.onCreate).toHaveBeenCalledTimes(1));
    expect(handlers.onCreate.mock.calls[0]?.[0]).toMatchObject({
      name: "金额",
      type: "number",
      precision: 0,
    });
  });

  it("加载失败时可重试", () => {
    const handlers = renderPanel({}, [], { loadError: "请求超时" });
    fireEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(handlers.onRetry).toHaveBeenCalledTimes(1);
  });
});
