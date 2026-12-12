import { act, renderHook } from "@testing-library/react";
import { createElement } from "react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";

import {
  configReferencesField,
  isCompletePermutation,
  useFieldMutations,
} from "@/hooks/useFieldMutations";
import { type ApiTransport, TransportProvider } from "@/hooks/transport";
import { ApiError, type ApiFetchOptions } from "@/lib/api";

interface TransportCall {
  path: string;
  method: string;
  body: string | null;
}

function createTransport(answer: (path: string, method: string) => unknown) {
  const calls: TransportCall[] = [];
  const transport = (async (path: string, options: ApiFetchOptions = {}) => {
    const method = options.method ?? "GET";
    calls.push({ path, method, body: options.body === undefined ? null : String(options.body) });
    return answer(path, method);
  }) as ApiTransport;
  return { transport, calls };
}

function wrapperFor(transport: ApiTransport) {
  return ({ children }: { children: ReactNode }) =>
    createElement(TransportProvider, { value: transport }, children);
}

describe("字段写入口", () => {
  it("建字段走 POST /tables/{id}/fields，请求体带选项与属性", async () => {
    const created = { id: "f-9", name: "状态", type: "single_select" };
    const { transport, calls } = createTransport(() => created);
    const { result, unmount } = renderHook(() => useFieldMutations("tbl-1"), {
      wrapper: wrapperFor(transport),
    });

    let outcome: Awaited<ReturnType<typeof result.current.createField>> | undefined;
    await act(async () => {
      outcome = await result.current.createField({
        name: "状态",
        type: "single_select",
        required: false,
        unique: false,
        options: [{ name: "待开始" }],
      });
    });

    expect(outcome).toEqual({ ok: true, field: created });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.path).toBe("/tables/tbl-1/fields");
    expect(calls[0]?.method).toBe("POST");
    expect(JSON.parse(calls[0]?.body ?? "null")).toEqual({
      name: "状态",
      type: "single_select",
      required: false,
      unique: false,
      options: [{ name: "待开始" }],
    });
    unmount();
  });

  it("类型变更走 PATCH，不改既有入口语义", async () => {
    const updated = { id: "f-1", name: "备注", type: "multi_select" };
    const { transport, calls } = createTransport(() => updated);
    const { result, unmount } = renderHook(() => useFieldMutations("tbl-1"), {
      wrapper: wrapperFor(transport),
    });

    let outcome: Awaited<ReturnType<typeof result.current.updateField>> | undefined;
    await act(async () => {
      outcome = await result.current.updateField("f-1", {
        name: "备注",
        required: false,
        unique: false,
        type: "multi_select",
        options: [{ name: "甲" }],
      });
    });

    expect(outcome).toEqual({ ok: true, field: updated });
    expect(calls[0]?.path).toBe("/tables/tbl-1/fields/f-1");
    expect(calls[0]?.method).toBe("PATCH");
    expect(JSON.parse(calls[0]?.body ?? "null")).toMatchObject({ type: "multi_select" });
    unmount();
  });

  it("删除字段后按视图配置取回降级提示，只留该字段的那条", async () => {
    const { transport, calls } = createTransport((path, method) => {
      if (method === "GET" && path === "/tables/tbl-1/views") {
        return {
          items: [
            { id: "v-1", name: "表格", type: "grid", config: { fields: [{ field: "f-1" }] } },
            { id: "v-2", name: "看板", type: "kanban", config: { group: ["f-2"] } },
          ],
        };
      }
      if (method === "GET" && path === "/views/v-1") {
        return {
          id: "v-1",
          name: "表格",
          warnings: [
            {
              field: "f-1",
              code: "view.field_deleted",
              message: "the field no longer exists and was ignored",
            },
            { field: "f-9", code: "view.field_deleted", message: "another field" },
          ],
        };
      }
      if (method === "GET" && path === "/views/v-2") {
        throw new Error("不引用被删字段的视图不该被请求");
      }
      return undefined;
    });
    const { result, unmount } = renderHook(() => useFieldMutations("tbl-1"), {
      wrapper: wrapperFor(transport),
    });

    let outcome: Awaited<ReturnType<typeof result.current.deleteField>> | undefined;
    await act(async () => {
      outcome = await result.current.deleteField("f-1");
    });

    expect(outcome).toEqual({
      ok: true,
      warnings: [
        {
          viewId: "v-1",
          viewName: "表格",
          field: "f-1",
          code: "view.field_deleted",
          message: "the field no longer exists and was ignored",
        },
      ],
    });
    expect(calls.map((call) => call.method + " " + call.path)).toEqual([
      "DELETE /tables/tbl-1/fields/f-1",
      "GET /tables/tbl-1/views",
      "GET /views/v-1",
    ]);
    unmount();
  });

  it("视图详情取不到时删除仍算成功，提示退化为空", async () => {
    const { transport } = createTransport((path, method) => {
      if (method === "GET" && path === "/tables/tbl-1/views") {
        return { items: [{ id: "v-1", name: "表格", config: { sort: [{ field: "f-1" }] } }] };
      }
      if (method === "GET" && path === "/views/v-1") {
        throw new ApiError(403, "policy.denied", "denied");
      }
      return undefined;
    });
    const { result, unmount } = renderHook(() => useFieldMutations("tbl-1"), {
      wrapper: wrapperFor(transport),
    });

    let outcome: Awaited<ReturnType<typeof result.current.deleteField>> | undefined;
    await act(async () => {
      outcome = await result.current.deleteField("f-1");
    });

    expect(outcome).toEqual({ ok: true, warnings: [] });
    unmount();
  });

  it("排序提交全部活跃字段的完整排列", async () => {
    const { transport, calls } = createTransport(() => []);
    const { result, unmount } = renderHook(() => useFieldMutations("tbl-1"), {
      wrapper: wrapperFor(transport),
    });

    let outcome: Awaited<ReturnType<typeof result.current.reorderFields>> | undefined;
    await act(async () => {
      outcome = await result.current.reorderFields(["f-primary", "f-note", "f-status"]);
    });

    expect(outcome).toEqual({ ok: true });
    expect(calls[0]?.path).toBe("/tables/tbl-1/fields/reorder");
    expect(calls[0]?.method).toBe("POST");
    expect(JSON.parse(calls[0]?.body ?? "null")).toEqual({
      field_ids: ["f-primary", "f-note", "f-status"],
    });
    unmount();
  });

  it("主字段不在首位的排列在本地拒绝，不发请求", async () => {
    const { transport, calls } = createTransport(() => []);
    const { result, unmount } = renderHook(() => useFieldMutations("tbl-1"), {
      wrapper: wrapperFor(transport),
    });
    const fields = [{ id: "f-primary", is_primary: true }, { id: "f-note" }, { id: "f-status" }];

    expect(isCompletePermutation(fields, ["f-note", "f-primary", "f-status"])).toBe(false);
    expect(isCompletePermutation(fields, ["f-primary", "f-note"])).toBe(false);
    expect(isCompletePermutation(fields, ["f-primary", "f-note", "f-status", "f-x"])).toBe(false);
    expect(isCompletePermutation(fields, ["f-primary", "f-note", "f-status"])).toBe(true);

    let outcome: Awaited<ReturnType<typeof result.current.reorderFields>> | undefined;
    await act(async () => {
      outcome = await result.current.reorderFields(["f-note", "f-primary", "f-status"], fields);
    });

    expect(outcome?.ok).toBe(false);
    expect(calls).toHaveLength(0);
    unmount();
  });

  it("恢复被删除的字段走 POST .../restore", async () => {
    const restored = { id: "f-1", name: "状态", type: "single_select" };
    const { transport, calls } = createTransport(() => restored);
    const { result, unmount } = renderHook(() => useFieldMutations("tbl-1"), {
      wrapper: wrapperFor(transport),
    });

    let outcome: Awaited<ReturnType<typeof result.current.restoreField>> | undefined;
    await act(async () => {
      outcome = await result.current.restoreField("f-1");
    });

    expect(outcome).toEqual({ ok: true, field: restored });
    expect(calls[0]?.path).toBe("/tables/tbl-1/fields/f-1/restore");
    expect(calls[0]?.method).toBe("POST");
    unmount();
  });

  it("失败原样返回 ApiError，不吞掉原因", async () => {
    const failure = new ApiError(409, "field.type_mismatch", "cannot convert", "req-1", {
      record_ids: ["rec-1"],
    });
    const { transport } = createTransport(() => {
      throw failure;
    });
    const { result, unmount } = renderHook(() => useFieldMutations("tbl-1"), {
      wrapper: wrapperFor(transport),
    });

    let outcome: Awaited<ReturnType<typeof result.current.updateField>> | undefined;
    await act(async () => {
      outcome = await result.current.updateField("f-1", { type: "number" });
    });

    expect(outcome?.ok).toBe(false);
    expect(outcome !== undefined && !outcome.ok ? outcome.error : null).toBe(failure);
    unmount();
  });

  it("请求在飞时 mutating 为真，结束后复位", async () => {
    let release: (() => void) | undefined;
    const transport = (async (path: string) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return { id: "f-9", path };
    }) as ApiTransport;
    const { result, unmount } = renderHook(() => useFieldMutations("tbl-1"), {
      wrapper: wrapperFor(transport),
    });

    let pending: Promise<unknown> | undefined;
    await act(async () => {
      pending = result.current.createField({
        name: "金额",
        type: "number",
        required: false,
        unique: false,
      });
    });
    expect(result.current.mutating).toBe(true);

    await act(async () => {
      release?.();
      await pending;
    });
    expect(result.current.mutating).toBe(false);
    unmount();
  });

  it("视图配置引用扫描覆盖各小节并按 id 精确匹配", () => {
    const config = {
      fields: [{ field: "f-1", width: 120 }],
      sort: [{ field: "f-2" }],
      filter: { and: [{ field: "f-3", op: "eq", value: "x" }] },
      group: ["f-4"],
      date_field: "f-5",
      form: { fields: [{ field: "f-6" }] },
    };
    for (const id of ["f-1", "f-2", "f-3", "f-4", "f-5", "f-6"]) {
      expect(configReferencesField(config, id)).toBe(true);
    }
    expect(configReferencesField(config, "f-10")).toBe(false);
    expect(configReferencesField(undefined, "f-1")).toBe(false);
  });
});
