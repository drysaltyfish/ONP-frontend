/**
 * /v1/collab 的帧定义与运行时校验（协议见 ONP-backend 的 docs/api/collab-protocol.md）。
 * 这一层只做「形状」：JSON 解析、必填字段、类型范围；语义在 session.ts。
 */

export class ProtocolError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "ProtocolError";
    this.code = code;
  }
}

export interface OpFrame {
  type: "op";
  id?: string;
  record_id: string;
  field_id: string;
  base_version: number;
  /** 原始 JSON 值：文本是字符串，数字/布尔/多选是后端接受的原始形态。 */
  value?: unknown;
  text_update?: string;
}

export interface TextStateFrame {
  type: "text_state";
  record_id: string;
  field_id: string;
  state_vector?: string;
}

export interface ResumeFrame {
  type: "resume";
  since: number;
}

export interface PresenceClientFrame {
  type: "presence";
  state: "active" | "away";
}

export interface CursorClientFrame {
  type: "cursor";
  record_id: string;
  field_id: string;
  offset: number;
}

export type ClientFrame =
  | OpFrame
  | TextStateFrame
  | ResumeFrame
  | PresenceClientFrame
  | CursorClientFrame;

export interface MergeConflict {
  paragraph: number;
  base?: string;
  client?: string;
  server?: string;
}

export interface MergeReport {
  conflict_count: number;
  conflicts: MergeConflict[];
  degraded?: boolean;
  degraded_reason?: string;
  warnings?: string[];
}

export interface HelloFrame {
  type: "hello";
  table_id: string;
  seq: number;
  session_id: string;
  heartbeat_seconds: number;
  resume_max_ops: number;
}

export interface OpAppliedFrame {
  type: "op_applied";
  seq: number;
  record_id: string;
  field_id: string;
  value: unknown;
  previous_value?: unknown;
  overwritten?: boolean;
  version: number;
  actor_id: string;
  op_id?: string;
  merge_report?: MergeReport;
  text_update?: string;
  duplicate?: boolean;
}

export interface RecordDeletedFrame {
  type: "record_deleted";
  seq: number;
  record_id: string;
  version: number;
  actor_id: string;
}

export interface RecordRestoredFrame {
  type: "record_restored";
  seq: number;
  record_id: string;
  version: number;
  actor_id: string;
}

export type RecordOpFrame = OpAppliedFrame | RecordDeletedFrame | RecordRestoredFrame;

export interface ConflictFrame {
  type: "conflict";
  record_id: string;
  field_id: string;
  reason: "record_deleted" | "base_version_ahead";
  current_version: number;
  current_value: unknown;
}

export interface ErrorFrame {
  type: "error";
  code: string;
  message: string;
  id?: string;
  details?: unknown;
}

export interface OpsFrame {
  type: "ops";
  ops: RecordOpFrame[];
  has_more: boolean;
}

export interface SnapshotRequiredFrame {
  type: "snapshot_required";
  since: number;
  oldest_seq: number;
}

export interface SnapshotFrame {
  type: "snapshot";
  records: Record<string, unknown>[];
  seq: number;
  chunk: number;
  total_chunks: number;
}

export interface TextUpdateFrame {
  type: "text_update";
  record_id: string;
  field_id: string;
  update: string;
  state_vector?: string;
  seq: number;
  version: number;
  warnings?: string[];
}

export interface TextSnapshotFrame {
  type: "text_snapshot";
  record_id: string;
  field_id: string;
  update: string;
  state_vector?: string;
  seq: number;
  version: number;
  warnings?: string[];
}

export interface PresenceServerFrame {
  type: "presence";
  users: { user_id: string; state: "active" | "away" }[];
  at: string;
}

export interface CursorServerFrame {
  type: "cursor";
  user_id: string;
  record_id: string;
  field_id: string;
  offset: number;
}

export interface ViewOpFrame {
  type: "view_op";
  view_id: string;
  table_id: string;
  version: number;
  config: Record<string, unknown>;
  actor_id: string;
  at: string;
}

export interface ViewDeletedFrame {
  type: "view_deleted";
  view_id: string;
  table_id: string;
  version: number;
  actor_id: string;
  at: string;
}

export type ServerFrame =
  | HelloFrame
  | RecordOpFrame
  | ConflictFrame
  | ErrorFrame
  | OpsFrame
  | SnapshotRequiredFrame
  | SnapshotFrame
  | TextUpdateFrame
  | TextSnapshotFrame
  | PresenceServerFrame
  | CursorServerFrame
  | ViewOpFrame
  | ViewDeletedFrame;
