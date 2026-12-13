import type { CollabSocketLike } from "@/hooks/collab/socket";

/** 内存 WebSocket：测试驱动 open / message / close，不连网络。 */
export class FakeSocket implements CollabSocketLike {
  readonly url: string;
  readyState = 0;
  readonly sent: string[] = [];
  closed: { code: number; reason: string } | null = null;
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  constructor(url: string) {
    this.url = url;
  }

  send(data: string): void {
    if (this.readyState !== 1) throw new Error("连接尚未打开");
    this.sent.push(data);
  }

  close(code = 1000, reason = ""): void {
    this.readyState = 3;
    this.closed = { code, reason };
    this.emitClose(code, reason, true);
  }

  open(): void {
    this.readyState = 1;
    this.onopen?.(new Event("open"));
  }

  message(data: unknown): void {
    this.onmessage?.({ data } as MessageEvent);
  }

  /** 服务端主动关闭：wasClean 与服务端一致。 */
  serverClose(code: number, reason = ""): void {
    this.readyState = 3;
    this.emitClose(code, reason, false);
  }

  private emitClose(code: number, reason: string, wasClean: boolean): void {
    this.onclose?.({ code, reason, wasClean } as CloseEvent);
  }
}
