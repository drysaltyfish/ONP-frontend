/**
 * 传输替身的注入点：页面永远走默认的 apiFetch，测试用 TransportProvider 换掉它。
 * 这样「hooks 是唯一数据源」可以在接口层验证，不需要起后端（票面「Testing Decisions」）。
 */
import { createContext, useContext } from "react";

import { apiFetch, type ApiFetchOptions } from "@/lib/api";

export type ApiTransport = <T>(path: string, options?: ApiFetchOptions) => Promise<T>;

const TransportContext = createContext<ApiTransport>(apiFetch);

export const TransportProvider = TransportContext.Provider;

export function useTransport(): ApiTransport {
  return useContext(TransportContext);
}
