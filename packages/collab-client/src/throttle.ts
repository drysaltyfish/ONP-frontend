/**
 * 令牌桶：协议限定每连接入站 50 帧/秒（突发两倍），这里用更保守的默认值。
 * 超出的动作排队，每个窗口放一批；它只负责别把服务端限流踩爆，不做 op 合并。
 */
export class RateLimiter {
  private tokens: number;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private queue: Array<() => void> = [];

  constructor(
    private readonly perSecond: number = 40,
    private readonly windowMs: number = 1000,
  ) {
    this.tokens = perSecond;
  }

  enqueue(action: () => void): void {
    this.queue.push(action);
    this.drain();
  }

  get pending(): number {
    return this.queue.length;
  }

  dispose(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.queue = [];
  }

  private drain(): void {
    while (this.queue.length > 0 && this.tokens >= 1) {
      this.tokens -= 1;
      const action = this.queue.shift();
      if (action !== undefined) action();
    }
    if (this.queue.length > 0 && this.timer === null) {
      this.timer = setTimeout(() => {
        this.tokens = this.perSecond;
        this.timer = null;
        this.drain();
      }, this.windowMs);
    }
  }
}
