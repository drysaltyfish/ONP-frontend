/**
 * 协同客户端的公开出口：只导出被消费的符号（apps/web 用 5 个，测试另用 CellTextDoc）。
 * 每次新增导出都要有本仓的消费者；协议内部的帧构造函数与 base64 不对外。
 */
export { CollabBridge } from "./bridge";
export type {
  BridgeEffect,
  BridgeState,
  BridgeStatus,
  ClientTransport,
  EditingIntent,
  PendingOperation,
  SendFailure,
  SendResult,
  SubmitFailure,
  SubmitResult,
  ViewState,
} from "./bridge";
export { CellTextDoc } from "./doc";
export type { ClientFrame } from "./frames";
export { encodeClientFrame, parseServerFrame } from "./protocol";
export { ProtocolError } from "./frames";
export { CollabSession } from "./session";
export type { CollabSessionOptions, SessionEvent, SessionListener } from "./session";
