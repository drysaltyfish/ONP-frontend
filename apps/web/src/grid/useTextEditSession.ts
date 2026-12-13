/**
 * 文本编辑会话的起止（票 m2-frontend-22 / 评审候选 8）。
 *
 * 网格只表达「现在在编辑哪一格」；文档的创建与释放由数据层跟这个生命周期绑定。
 * 回调的闭包稳定性留在网格内：这里用 ref 保存最新回调，卸载时补发一次结束，
 * 不必让调用方每次渲染都传新函数还不重触发。
 */
import { useEffect, useRef } from "react";

export interface TextSessionCell {
  recordId: string;
  fieldId: string;
}

export function useTextEditSession(
  active: TextSessionCell | null,
  onBegin?: (recordId: string, fieldId: string) => void,
  onEnd?: (recordId: string, fieldId: string) => void,
): void {
  const previous = useRef<TextSessionCell | null>(null);
  const callbacks = useRef({ onBegin, onEnd });

  useEffect(() => {
    callbacks.current = { onBegin, onEnd };
  }, [onBegin, onEnd]);

  const recordId = active?.recordId ?? null;
  const fieldId = active?.fieldId ?? null;
  useEffect(() => {
    const prev = previous.current;
    if (prev?.recordId === recordId && prev?.fieldId === fieldId) return;
    previous.current = recordId !== null && fieldId !== null ? { recordId, fieldId } : null;
    if (prev !== null) callbacks.current.onEnd?.(prev.recordId, prev.fieldId);
    if (recordId !== null && fieldId !== null) callbacks.current.onBegin?.(recordId, fieldId);
  }, [fieldId, recordId]);

  // 编辑中卸载（切表、切视图）也要结束文本会话：桥只在连接关闭时统一销毁文档。
  useEffect(() => {
    return () => {
      const prev = previous.current;
      if (prev !== null) callbacks.current.onEnd?.(prev.recordId, prev.fieldId);
      previous.current = null;
    };
  }, []);
}
