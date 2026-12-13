/**
 * 一张表的协同连接（票 m2-frontend-18）。
 *
 * 组件只从这里读连接状态与帧影响，不直接持 WebSocket、不 import provider（约定第 1 条）。
 * 连接按表建：换表先停旧连接再建新连接，卸载即清理；令牌始终从 `lib/session.ts` 取。
 */
import type { BridgeEffect } from "@onp/collab-client";
import { useEffect, useMemo, useSyncExternalStore, useState } from "react";

import {
  CollabConnectionStore,
  type CollabConnectionOptions,
  type CollabConnectionSnapshot,
  IDLE_COLLAB_SNAPSHOT,
} from "@/hooks/collab/store";
import { onSessionEnded } from "@/lib/session";

const NOOP_UNSUBSCRIBE = (): void => {};
const NOOP_EFFECT_UNSUBSCRIBE = (): void => {};
const idleSubscribe = (): (() => void) => NOOP_UNSUBSCRIBE;
const idleGetSnapshot = (): CollabConnectionSnapshot => IDLE_COLLAB_SNAPSHOT;
const noopSubscribeEffects = (): (() => void) => NOOP_EFFECT_UNSUBSCRIBE;

export interface CollabConnectionState extends CollabConnectionSnapshot {
  /** 写入端口：通道只拿这五个方法，不拿整个桥。 */
  writer: CollabConnectionStore["writer"];
  /** 光标与在线状态端口。 */
  presence: CollabConnectionStore["presence"];
  /** 订阅桥翻译出的本地影响；换表或卸载时自动退订。 */
  subscribe: (listener: (effect: BridgeEffect) => void) => () => void;
}

export type { CollabConnectionOptions };

export function useCollabConnection(
  tableId: string,
  options: CollabConnectionOptions = {},
): CollabConnectionState {
  // 连接参数只在挂载时取一次：调用方每次渲染新建工厂函数不该导致重连。
  const [initialOptions] = useState(() => options);
  const store = useMemo(
    () => (tableId === "" ? null : new CollabConnectionStore(tableId, initialOptions)),
    [initialOptions, tableId],
  );
  const snapshot = useSyncExternalStore(
    store?.subscribe ?? idleSubscribe,
    store?.getSnapshot ?? idleGetSnapshot,
  );

  useEffect(() => {
    if (store === null) return;
    store.start();
    // 会话结束后连接不再有意义：停在这里，等重新登录再挂载新的连接。
    const unsubscribeSession = onSessionEnded(() => store.stop());
    return () => {
      unsubscribeSession();
      store.stop();
    };
  }, [store]);

  return {
    ...snapshot,
    writer: store?.writer ?? null,
    presence: store?.presence ?? null,
    subscribe: store?.subscribeEffects ?? noopSubscribeEffects,
  };
}
