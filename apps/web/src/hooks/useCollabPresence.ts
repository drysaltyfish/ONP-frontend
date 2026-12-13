/**
 * 在线状态与光标（票 m2-frontend-21）。
 *
 * 服务端只广播聚合后的 presence 与其它用户的光标；本地不显示自己、断线清空、切表重建。
 * 发送侧按单元格 100ms、整连接 100ms 节流（协议上限 10 条/秒），拖过几格只发最后一个位置。
 */
import type { BridgeEffect } from "@onp/collab-client";
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";

import type { CollabConnectionState } from "@/hooks/useCollabConnection";

export interface PresenceUser {
  userId: string;
  state: "active" | "away";
}

export interface RemoteCursor {
  userId: string;
  recordId: string;
  fieldId: string;
}

export interface PresenceSnapshot {
  users: readonly PresenceUser[];
  /** 键是 `${recordId}:${fieldId}`，值是停在该格上的其它用户。 */
  cursors: ReadonlyMap<string, readonly RemoteCursor[]>;
  /** 与 cursors 同源，预先投影成用户 ID 列表：网格逐格读取时不新建数组。 */
  userIdsByCell: ReadonlyMap<string, readonly string[]>;
}

const EMPTY: PresenceSnapshot = { users: [], cursors: new Map(), userIdsByCell: new Map() };

function keyOf(recordId: string, fieldId: string): string {
  return recordId + ":" + fieldId;
}

/** 外部状态容器：presence 帧与光标帧高频到达，不放进 React state 的逐帧 setState。 */
class PresenceStore {
  private users: PresenceUser[] = [];
  private readonly cursorByUser = new Map<string, RemoteCursor>();
  private snapshot: PresenceSnapshot = EMPTY;
  private readonly listeners = new Set<() => void>();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): PresenceSnapshot => this.snapshot;

  applyPresence(users: readonly PresenceUser[]): void {
    const same =
      users.length === this.users.length &&
      users.every(
        (user, index) =>
          user.userId === this.users[index]?.userId && user.state === this.users[index]?.state,
      );
    const present = new Set(this.users.map((user) => user.userId));
    this.users = [...users];
    for (const user of users) present.add(user.userId);
    for (const userId of this.cursorByUser.keys()) {
      if (!present.has(userId)) this.cursorByUser.delete(userId);
    }
    if (same && this.cursorByUser.size === this.snapshot.cursors.size) return;
    this.publish();
  }

  applyCursor(cursor: RemoteCursor): void {
    const existing = this.cursorByUser.get(cursor.userId);
    if (
      existing !== undefined &&
      existing.recordId === cursor.recordId &&
      existing.fieldId === cursor.fieldId
    ) {
      return;
    }
    this.cursorByUser.set(cursor.userId, cursor);
    this.publish();
  }

  clear(): void {
    if (this.users.length === 0 && this.cursorByUser.size === 0) return;
    this.users = [];
    this.cursorByUser.clear();
    this.publish();
  }

  private publish(): void {
    const cursors = new Map<string, RemoteCursor[]>();
    for (const cursor of this.cursorByUser.values()) {
      const key = keyOf(cursor.recordId, cursor.fieldId);
      const list = cursors.get(key);
      if (list === undefined) cursors.set(key, [cursor]);
      else list.push(cursor);
    }
    const userIdsByCell = new Map<string, string[]>();
    for (const [key, list] of cursors)
      userIdsByCell.set(
        key,
        list.map((cursor) => cursor.userId),
      );
    this.snapshot = { users: this.users, cursors, userIdsByCell };
    for (const listener of this.listeners) listener();
  }
}

export interface CollabPresenceState {
  users: PresenceSnapshot["users"];
  /** 键是 `${recordId}:${fieldId}`：网格逐格读取时不新建数组。 */
  userIdsByCell: PresenceSnapshot["userIdsByCell"];
  /** 把当前选中的单元格告诉别人：同格 100ms 内只发一次，期间移动只保留最后一个位置。 */
  sendCursor: (recordId: string, fieldId: string) => void;
}

export function useCollabPresence(connection: CollabConnectionState): CollabPresenceState {
  const store = useMemo(() => new PresenceStore(), []);
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const { subscribe, ready, presence } = connection;
  const lastSentAt = useRef(0);
  const lastKey = useRef("");
  const pendingCell = useRef<{ recordId: string; fieldId: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!ready) {
      // 断线、换表与同步中都先清空：留着上一张表的光标会指错格。
      store.clear();
      return;
    }
    return subscribe((effect: BridgeEffect) => {
      if (effect.kind === "presence") {
        store.applyPresence(effect.users);
        return;
      }
      if (effect.kind === "cursor") {
        store.applyCursor({
          userId: effect.userId,
          recordId: effect.recordId,
          fieldId: effect.fieldId,
        });
        return;
      }
      if (effect.kind === "status" && effect.status !== "ready") store.clear();
    });
  }, [ready, store, subscribe]);

  // 在线状态是瞬时状态：页面切到后台时告诉服务端 away，回来再标 active。
  useEffect(() => {
    if (!ready || presence === null) return;
    presence.sendPresence("active");
    const onVisibility = () => {
      presence.sendPresence(document.visibilityState === "hidden" ? "away" : "active");
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [presence, ready]);

  const sendNow = useCallback(
    (recordId: string, fieldId: string) => {
      if (presence === null) return;
      presence.sendCursor(recordId, fieldId, 0);
      lastSentAt.current = Date.now();
      lastKey.current = keyOf(recordId, fieldId);
    },
    [presence],
  );

  const sendCursor = useCallback(
    (recordId: string, fieldId: string) => {
      if (!ready || presence === null) return;
      const key = keyOf(recordId, fieldId);
      const now = Date.now();
      const elapsed = now - lastSentAt.current;
      if (key === lastKey.current && elapsed < 100) return;
      if (elapsed >= 100) {
        sendNow(recordId, fieldId);
        return;
      }
      pendingCell.current = { recordId, fieldId };
      if (timer.current !== null) return;
      timer.current = setTimeout(() => {
        timer.current = null;
        const pending = pendingCell.current;
        pendingCell.current = null;
        if (pending !== null) sendNow(pending.recordId, pending.fieldId);
      }, 100 - elapsed);
    },
    [presence, ready, sendNow],
  );

  useEffect(() => {
    const pendingTimer = timer;
    return () => {
      if (pendingTimer.current !== null) clearTimeout(pendingTimer.current);
      pendingTimer.current = null;
    };
  }, []);

  return {
    users: snapshot.users,
    userIdsByCell: snapshot.userIdsByCell,
    sendCursor,
  };
}
