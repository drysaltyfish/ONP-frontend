/**
 * 会话令牌存放（docs/adr/0004）：access 只驻内存，refresh 进 sessionStorage。
 * 刷新页面仍在，关标签页即失效；跨标签页不共享——refresh 单次轮换下这是必须的。
 * 浏览器存储只允许出现在数据访问层（约定第 1 条），组件通过 hooks 使用，不直接读写这里。
 */

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
}

/** 会话结束后整页登出的订阅者；由应用外壳注册，传输层只负责发信号。 */
type SessionEndedListener = () => void;

const REFRESH_TOKEN_KEY = "onp.session.refresh_token";

let accessToken: string | null = null;
const sessionEndedListeners = new Set<SessionEndedListener>();

export function getAccessToken(): string | null {
  return accessToken;
}

export function getRefreshToken(): string | null {
  try {
    return sessionStorage.getItem(REFRESH_TOKEN_KEY);
  } catch {
    return null;
  }
}

/** 登录或刷新成功后写入令牌对。 */
export function setSession(tokens: SessionTokens): void {
  accessToken = tokens.accessToken;
  try {
    sessionStorage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken);
  } catch {
    // 禁用存储的浏览器里退化成仅内存会话：本页可用，刷新即掉登录。
  }
}

/**
 * 清理会话。只有确实存在会话时才发一次「会话结束」信号，
 * 这样并发 401 合并刷新失败时，页面只会收到一次登出。
 */
export function clearSession(): void {
  const hadSession = accessToken !== null || getRefreshToken() !== null;
  accessToken = null;
  try {
    sessionStorage.removeItem(REFRESH_TOKEN_KEY);
  } catch {
    // 读不到存储时无需清理。
  }
  if (!hadSession) return;
  for (const listener of sessionEndedListeners) listener();
}

/** 订阅「会话结束」信号，返回退订函数。 */
export function onSessionEnded(listener: SessionEndedListener): () => void {
  sessionEndedListeners.add(listener);
  return () => {
    sessionEndedListeners.delete(listener);
  };
}
