/**
 * 字段维护写入口（票 m2-frontend-10）：建、改、删、恢复与全量排序。
 *
 * 结果按成功 / 失败返回而不是抛出：弹层要留在原地显示原因，用户改过的草稿不能丢。
 * 表格列表的刷新由页面调用 useFields 的 reload 完成（与票 09 的写入口同一取舍）：
 * 写入口不持有 QueryClient，页面在没有 Provider 的测试环境里也能渲染。
 */
import type { Field } from "@/lib/contract";
import type { paths } from "@onp/api-types";
import { useCallback, useState } from "react";

import { useTransport, type ApiTransport } from "@/hooks/transport";
import { ApiError, asApiError } from "@/lib/api";

type FieldCreateRequest =
  paths["/tables/{table_id}/fields"]["post"]["requestBody"]["content"]["application/json"];
type FieldPatchRequest =
  paths["/tables/{table_id}/fields/{field_id}"]["patch"]["requestBody"]["content"]["application/json"];
type FieldResponse =
  paths["/tables/{table_id}/fields"]["post"]["responses"][201]["content"]["application/json"];
type ViewsResponse =
  paths["/tables/{table_id}/views"]["get"]["responses"][200]["content"]["application/json"];
type ViewDetail = paths["/views/{view_id}"]["get"]["responses"][200]["content"]["application/json"];

/** 删除后视图给出的降级提示：来自 GET /views/{id} 的 warnings，不是前端推断。 */
export interface FieldViewWarning {
  viewId: string;
  viewName: string;
  field: string | null;
  code: string | null;
  message: string | null;
}

export type FieldWriteResult = { ok: true; field: Field } | { ok: false; error: ApiError };

export type FieldDeleteResult =
  | { ok: true; warnings: FieldViewWarning[] }
  | { ok: false; error: ApiError };

export type FieldReorderResult = { ok: true } | { ok: false; error: ApiError };

export interface FieldMutations {
  createField: (input: FieldCreateRequest) => Promise<FieldWriteResult>;
  updateField: (fieldId: string, patch: FieldPatchRequest) => Promise<FieldWriteResult>;
  deleteField: (fieldId: string) => Promise<FieldDeleteResult>;
  /** 归档窗口（30 天）内恢复；恢复入口只在删除后的同一次会话里给，不做回收站页面。 */
  restoreField: (fieldId: string) => Promise<FieldWriteResult>;
  /** 提交全量排列；给了活跃字段就本地先校验，不符合服务端口径的排列不发请求。 */
  reorderFields: (fieldIds: string[], fields?: readonly Field[]) => Promise<FieldReorderResult>;
  /** 有请求在飞：入口按钮据此禁用，避免重复提交。 */
  mutating: boolean;
}

/** 客户端合成的错误码：排列不完整时本地就拒绝，与 response.invalid 同族。 */
const INCOMPLETE_PERMUTATION_CODE = "field.reorder_incomplete";

/**
 * 视图配置里是否出现过某个字段。删除字段不改写视图配置，
 * 因此按 id 深扫配置就能挑出「删除后一定会降级」的视图，避免逐个视图详情都请求一遍。
 */
export function configReferencesField(config: unknown, fieldId: string): boolean {
  if (typeof config === "string") return config === fieldId;
  if (Array.isArray(config)) return config.some((item) => configReferencesField(item, fieldId));
  if (typeof config !== "object" || config === null) return false;
  return Object.values(config).some((value) => configReferencesField(value, fieldId));
}

/** 排列校验：与服务端 validatePermutation 同口径——每个活跃字段恰好一次，主字段在首位。 */
export function isCompletePermutation(fields: readonly Field[], ids: readonly string[]): boolean {
  const active = fields.map((field) => field.id).filter((id): id is string => id !== undefined);
  if (ids.length !== active.length) return false;
  if (new Set(ids).size !== ids.length) return false;
  const known = new Set(active);
  if (ids.some((id) => !known.has(id))) return false;
  const primary = fields.find((field) => field.is_primary === true);
  if (primary?.id === undefined) return true;
  return ids[0] === primary.id;
}

/**
 * 删除后逐个视图取降级提示：只向配置里引用该字段的视图要详情，其余视图不会降级。
 * 提示是删除的后续信息，取不到不影响删除本身成功，因此这里吞掉异常、返回空列表。
 */
async function collectViewWarnings(
  transport: ApiTransport,
  tableId: string,
  fieldId: string,
): Promise<FieldViewWarning[]> {
  try {
    const listed = await transport<ViewsResponse>(
      "/tables/" + encodeURIComponent(tableId) + "/views",
    );
    const candidates = (listed.items ?? []).filter(
      (view): view is NonNullable<typeof view> & { id: string } =>
        view.id !== undefined && configReferencesField(view.config, fieldId),
    );
    const warnings: FieldViewWarning[] = [];
    for (const view of candidates) {
      const detail = await transport<ViewDetail>("/views/" + encodeURIComponent(view.id));
      for (const warning of detail.warnings ?? []) {
        if (warning.field !== fieldId) continue;
        warnings.push({
          viewId: view.id,
          viewName: detail.name ?? view.name ?? view.id,
          field: warning.field ?? null,
          code: warning.code ?? null,
          message: warning.message ?? null,
        });
      }
    }
    return warnings;
  } catch {
    return [];
  }
}

export function useFieldMutations(tableId: string): FieldMutations {
  const transport = useTransport();
  const [inFlight, setInFlight] = useState(0);

  const track = useCallback(<T>(task: () => Promise<T>): Promise<T> => {
    setInFlight((count) => count + 1);
    return task().finally(() => setInFlight((count) => count - 1));
  }, []);

  const fieldsPath = "/tables/" + encodeURIComponent(tableId) + "/fields";
  const fieldPath = useCallback(
    (fieldId: string) => fieldsPath + "/" + encodeURIComponent(fieldId),
    [fieldsPath],
  );

  const createField = useCallback(
    async (input: FieldCreateRequest): Promise<FieldWriteResult> => {
      try {
        const field = await track(() =>
          transport<FieldResponse>(fieldsPath, { method: "POST", body: JSON.stringify(input) }),
        );
        return { ok: true, field };
      } catch (rawError) {
        return { ok: false, error: asApiError(rawError) };
      }
    },
    [fieldsPath, track, transport],
  );

  const updateField = useCallback(
    async (fieldId: string, patch: FieldPatchRequest): Promise<FieldWriteResult> => {
      try {
        const field = await track(() =>
          transport<FieldResponse>(fieldPath(fieldId), {
            method: "PATCH",
            body: JSON.stringify(patch),
          }),
        );
        return { ok: true, field };
      } catch (rawError) {
        return { ok: false, error: asApiError(rawError) };
      }
    },
    [fieldPath, track, transport],
  );

  const deleteField = useCallback(
    async (fieldId: string): Promise<FieldDeleteResult> => {
      try {
        await track(() => transport<undefined>(fieldPath(fieldId), { method: "DELETE" }));
      } catch (rawError) {
        return { ok: false, error: asApiError(rawError) };
      }
      return { ok: true, warnings: await collectViewWarnings(transport, tableId, fieldId) };
    },
    [fieldPath, tableId, track, transport],
  );

  const restoreField = useCallback(
    async (fieldId: string): Promise<FieldWriteResult> => {
      try {
        const field = await track(() =>
          transport<FieldResponse>(fieldPath(fieldId) + "/restore", { method: "POST" }),
        );
        return { ok: true, field };
      } catch (rawError) {
        return { ok: false, error: asApiError(rawError) };
      }
    },
    [fieldPath, track, transport],
  );

  const reorderFields = useCallback(
    async (fieldIds: string[], fields?: readonly Field[]): Promise<FieldReorderResult> => {
      if (fields !== undefined && !isCompletePermutation(fields, fieldIds)) {
        return {
          ok: false,
          error: new ApiError(
            0,
            INCOMPLETE_PERMUTATION_CODE,
            "排序必须提交全部活跃字段的完整排列，主字段固定首位",
          ),
        };
      }
      try {
        await track(() =>
          transport<Field[]>(fieldsPath + "/reorder", {
            method: "POST",
            body: JSON.stringify({ field_ids: fieldIds }),
          }),
        );
        return { ok: true };
      } catch (rawError) {
        return { ok: false, error: asApiError(rawError) };
      }
    },
    [fieldsPath, track, transport],
  );

  return {
    createField,
    updateField,
    deleteField,
    restoreField,
    reorderFields,
    mutating: inFlight > 0,
  };
}
