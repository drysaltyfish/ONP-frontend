/**
 * 后端错误码 → 可读文案的共用入口（约定第 3 条：写清后果、保留错误提示）。
 *
 * 字段维护与建表各自只提供自己的错误码文案表；403 与「退回服务端文案」两条规则在这里收口一次，
 * 两处不再各写一份同形的 switch。
 */
import type { ApiError } from "@/lib/api";

/** 标题说为什么，detail 只在服务端给了具体原因时才有。 */
export interface ErrorCopy {
  title: string;
  detail: string | null;
}

/** 一种错误码的文案构造函数：需要 details 的码自己取。 */
export type ErrorCopyBuilder = (error: ApiError) => ErrorCopy;

/**
 * 按错误码取文案：表里没有的，403 用调用方给的无权限原因，其余退回服务端文案。
 * 不编造原因，也不吞掉服务端给的那句话。
 */
export function describeApiError(
  error: ApiError,
  builders: Readonly<Record<string, ErrorCopyBuilder>>,
  forbiddenTitle: string,
): ErrorCopy {
  const build = builders[error.code];
  if (build !== undefined) return build(error);
  if (error.status === 403) return { title: forbiddenTitle, detail: null };
  return { title: error.message, detail: null };
}
