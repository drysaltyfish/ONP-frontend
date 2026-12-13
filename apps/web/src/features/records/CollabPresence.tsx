/**
 * 在线成员（票 m2-frontend-21）：头像位退化为用户 ID 尾段，完整 ID 放在 title 与读屏文本里。
 * 头像颜色不另立主题：同表成员是一个状态，不需要用颜色区分身份（视觉 token 单源）。
 */
import type { PresenceUser } from "@/hooks/useCollabPresence";

export interface CollabPresenceProps {
  users: readonly PresenceUser[];
}

function initialsOf(userId: string): string {
  return userId.slice(-2).toUpperCase();
}

export function CollabPresence({ users }: CollabPresenceProps) {
  if (users.length === 0) return null;
  return (
    <ul aria-label="在线成员" className="flex items-center gap-1">
      {users.map((user) => (
        <li
          key={user.userId}
          title={user.userId}
          className={
            "inline-flex size-6 items-center justify-center rounded-full bg-surface-muted text-xs text-muted-foreground" +
            (user.state === "away" ? " opacity-60" : "")
          }
        >
          <span className="sr-only">{user.userId}</span>
          <span aria-hidden="true">{initialsOf(user.userId)}</span>
        </li>
      ))}
    </ul>
  );
}
