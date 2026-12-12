/**
 * 工作区结构写入口：建应用与建表（票 m2-frontend-09）。
 *
 * 应用创建复用后端的一次性建默认表（ONP-backend docs/data-model.md），表创建可带初始字段；
 * 结果按成功 / 失败返回而不是抛出：弹层要留在原地显示原因，草稿不能丢。
 *
 * 列表的刷新由页面调用列表 hook 的 reload 完成：列表键与加载态归列表 hook，
 * 写入口不持有 QueryClient，页面在没有 Provider 的测试环境里也能渲染（tests/app/shell.test.tsx）。
 */
import type { components, paths } from "@onp/api-types";
import { useCallback } from "react";

import { useTransport } from "@/hooks/transport";
import { ApiError, asApiError } from "@/lib/api";
import type { AppCreateRequest, TableCreateRequest } from "@/lib/contract";

type FieldTypeName = components["schemas"]["FieldType"];

type AppCreateResponse = paths["/apps"]["post"]["responses"][201]["content"]["application/json"];

type TableCreateResponse =
  paths["/apps/{app_id}/tables"]["post"]["responses"][201]["content"]["application/json"];

export interface CreateTableFieldInput {
  name: string;
  type: FieldTypeName;
  /** 单选 / 多选建表时的初始选项；选项 id 由后端生成，客户端只交名称（票 m2-frontend-10）。 */
  options?: { name: string }[];
  /** 类型属性（数字的 precision、日期的 format 等）。 */
  property?: Record<string, unknown>;
}

export interface CreateTableInput {
  name: string;
  fields: CreateTableFieldInput[];
}

/** 建表请求体里的一条字段：类型直接取生成契约，UI 输入在下面显式映射过来。 */
type TableCreateField = NonNullable<TableCreateRequest["fields"]>[number];

/**
 * UI 输入 → 线格式：初始字段只交名称、类型与（选项类的）选项名称，选项 id 由后端生成。
 * 映射写成显式赋值，字段表单加一个属性时编译器会在这里报错（约定第 9 条）。
 */
function tableCreateFieldOf(input: CreateTableFieldInput): TableCreateField {
  const body: TableCreateField = { name: input.name, type: input.type };
  if (input.options !== undefined) {
    body.options = input.options.map((option) => ({ name: option.name }));
  }
  if (input.property !== undefined) body.property = input.property;
  return body;
}

export type CreateAppResult = { ok: true; appId: string } | { ok: false; error: ApiError };

export type CreateTableResult = { ok: true; tableId: string } | { ok: false; error: ApiError };

export interface WorkspaceMutations {
  createApp: (input: { name: string }) => Promise<CreateAppResult>;
  createTable: (appId: string, input: CreateTableInput) => Promise<CreateTableResult>;
}

/** 客户端合成的错误码：2xx 响应缺少 id 时用它，与 lib/api.ts 的 response.invalid_json 同族。 */
const MISSING_ID_CODE = "response.invalid";

export function useWorkspaceMutations(): WorkspaceMutations {
  const transport = useTransport();

  const createApp = useCallback(
    async (input: { name: string }): Promise<CreateAppResult> => {
      const body: AppCreateRequest = { name: input.name };
      try {
        const created = await transport<AppCreateResponse>("/apps", {
          method: "POST",
          body: JSON.stringify(body),
        });
        // 契约把 id 标成可选；缺了就没有可进入的应用，按失败处理而不是跳到一个空地址。
        if (created.id === undefined) {
          return { ok: false, error: new ApiError(0, MISSING_ID_CODE, "服务端未返回应用 id") };
        }
        return { ok: true, appId: created.id };
      } catch (rawError) {
        return { ok: false, error: asApiError(rawError) };
      }
    },
    [transport],
  );

  const createTable = useCallback(
    async (appId: string, input: CreateTableInput): Promise<CreateTableResult> => {
      const body: TableCreateRequest = {
        name: input.name,
        fields: input.fields.map(tableCreateFieldOf),
      };
      try {
        const created = await transport<TableCreateResponse>(
          "/apps/" + encodeURIComponent(appId) + "/tables",
          { method: "POST", body: JSON.stringify(body) },
        );
        if (created.id === undefined) {
          return { ok: false, error: new ApiError(0, MISSING_ID_CODE, "服务端未返回数据表 id") };
        }
        return { ok: true, tableId: created.id };
      } catch (rawError) {
        return { ok: false, error: asApiError(rawError) };
      }
    },
    [transport],
  );

  return { createApp, createTable };
}
