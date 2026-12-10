import { ProtocolError } from "./frames";
import type {
  ClientFrame,
  ConflictFrame,
  CursorServerFrame,
  ErrorFrame,
  HelloFrame,
  MergeReport,
  OpsFrame,
  PresenceServerFrame,
  RecordOpFrame,
  ServerFrame,
  SnapshotFrame,
  SnapshotRequiredFrame,
  TextSnapshotFrame,
  TextUpdateFrame,
  ViewDeletedFrame,
  ViewOpFrame,
} from "./frames";

function invalid(message: string): never {
  throw new ProtocolError("protocol.invalid_payload", message);
}

function asObject(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    invalid("帧必须是 JSON 对象");
  return value as Record<string, unknown>;
}

function asString(object: Record<string, unknown>, name: string): string {
  const value = object[name];
  if (typeof value !== "string") invalid("字段 " + name + " 必须是字符串");
  return value;
}

function asNumber(object: Record<string, unknown>, name: string): number {
  const value = object[name];
  if (typeof value !== "number" || !Number.isFinite(value)) invalid("字段 " + name + " 必须是数字");
  return value;
}

function asNullableString(object: Record<string, unknown>, name: string): string | null {
  const value = object[name];
  if (value === null) return null;
  if (typeof value !== "string") invalid("字段 " + name + " 必须是字符串或 null");
  return value;
}

function optionalString(object: Record<string, unknown>, name: string): string | undefined {
  const value = object[name];
  if (value === undefined) return undefined;
  if (typeof value !== "string") invalid("字段 " + name + " 必须是字符串");
  return value;
}

function asArray(object: Record<string, unknown>, name: string): unknown[] {
  const value = object[name];
  if (!Array.isArray(value)) invalid("字段 " + name + " 必须是数组");
  return value;
}

/** Yjs 二进制在帧里一律 base64；空串是合法的「没有增量」。 */
export function isBase64(value: string): boolean {
  if (value === "") return true;
  if (value.length % 4 !== 0) return false;
  return /^[A-Za-z0-9+/]+={0,2}$/.test(value);
}

function parseMergeReport(value: unknown): MergeReport | undefined {
  if (value === undefined) return undefined;
  const object = asObject(value);
  const conflicts = asArray(object, "conflicts").map((item) => {
    const entry = asObject(item);
    const conflict: { paragraph: number; base?: string; client?: string; server?: string } = {
      paragraph: asNumber(entry, "paragraph"),
    };
    const base = optionalString(entry, "base");
    const client = optionalString(entry, "client");
    const server = optionalString(entry, "server");
    if (base !== undefined) conflict.base = base;
    if (client !== undefined) conflict.client = client;
    if (server !== undefined) conflict.server = server;
    return conflict;
  });
  const report: MergeReport = {
    conflict_count: asNumber(object, "conflict_count"),
    conflicts,
  };
  const degraded = object["degraded"];
  if (typeof degraded === "boolean") report.degraded = degraded;
  const reason = optionalString(object, "degraded_reason");
  if (reason !== undefined) report.degraded_reason = reason;
  const warnings = object["warnings"];
  if (warnings !== undefined)
    report.warnings = asArray(object, "warnings").map((item) => String(item));
  return report;
}

function parseRecordOp(value: unknown): RecordOpFrame {
  const object = asObject(value);
  const type = object["type"];
  if (typeof type !== "string") invalid("记录操作缺少 type");
  if (type === "op_applied") {
    const frame: RecordOpFrame = {
      type: "op_applied",
      seq: asNumber(object, "seq"),
      record_id: asString(object, "record_id"),
      field_id: asString(object, "field_id"),
      value: asNullableString(object, "value"),
      version: asNumber(object, "version"),
      actor_id: asString(object, "actor_id"),
    };
    const previous = object["previous_value"];
    if (previous === null || typeof previous === "string") frame.previous_value = previous;
    const overwritten = object["overwritten"];
    if (typeof overwritten === "boolean") frame.overwritten = overwritten;
    const opId = optionalString(object, "op_id");
    if (opId !== undefined) frame.op_id = opId;
    const report = parseMergeReport(object["merge_report"]);
    if (report !== undefined) frame.merge_report = report;
    const textUpdate = optionalString(object, "text_update");
    if (textUpdate !== undefined) frame.text_update = textUpdate;
    const duplicate = object["duplicate"];
    if (typeof duplicate === "boolean") frame.duplicate = duplicate;
    return frame;
  }
  if (type === "record_deleted" || type === "record_restored") {
    return {
      type,
      seq: asNumber(object, "seq"),
      record_id: asString(object, "record_id"),
      version: asNumber(object, "version"),
      actor_id: asString(object, "actor_id"),
    };
  }
  throw new ProtocolError("protocol.unknown_type", "未知的记录操作类型：" + type);
}

function parseHello(object: Record<string, unknown>): HelloFrame {
  return {
    type: "hello",
    table_id: asString(object, "table_id"),
    seq: asNumber(object, "seq"),
    session_id: asString(object, "session_id"),
    heartbeat_seconds: asNumber(object, "heartbeat_seconds"),
    resume_max_ops: asNumber(object, "resume_max_ops"),
  };
}

function parseConflict(object: Record<string, unknown>): ConflictFrame {
  const reason = asString(object, "reason");
  if (reason !== "record_deleted" && reason !== "base_version_ahead") {
    throw new ProtocolError("protocol.invalid_payload", "未知的冲突原因：" + reason);
  }
  return {
    type: "conflict",
    record_id: asString(object, "record_id"),
    field_id: asString(object, "field_id"),
    reason,
    current_version: asNumber(object, "current_version"),
    current_value: asNullableString(object, "current_value"),
  };
}

function parseError(object: Record<string, unknown>): ErrorFrame {
  const frame: ErrorFrame = {
    type: "error",
    code: asString(object, "code"),
    message: asString(object, "message"),
  };
  const id = optionalString(object, "id");
  if (id !== undefined) frame.id = id;
  if (object["details"] !== undefined) frame.details = object["details"];
  return frame;
}

function parseOps(object: Record<string, unknown>): OpsFrame {
  const hasMore = object["has_more"];
  if (typeof hasMore !== "boolean") invalid("字段 has_more 必须是布尔值");
  return {
    type: "ops",
    ops: asArray(object, "ops").map(parseRecordOp),
    has_more: hasMore,
  };
}

function parseSnapshotRequired(object: Record<string, unknown>): SnapshotRequiredFrame {
  return {
    type: "snapshot_required",
    since: asNumber(object, "since"),
    oldest_seq: asNumber(object, "oldest_seq"),
  };
}

function parseSnapshot(object: Record<string, unknown>): SnapshotFrame {
  const records = asArray(object, "records").map((item) => asObject(item));
  return {
    type: "snapshot",
    records,
    seq: asNumber(object, "seq"),
    chunk: asNumber(object, "chunk"),
    total_chunks: asNumber(object, "total_chunks"),
  };
}

function parseTextFrame(
  type: "text_update" | "text_snapshot",
  object: Record<string, unknown>,
): TextUpdateFrame | TextSnapshotFrame {
  const frame = {
    type,
    record_id: asString(object, "record_id"),
    field_id: asString(object, "field_id"),
    update: asString(object, "update"),
    seq: asNumber(object, "seq"),
    version: asNumber(object, "version"),
  } as TextUpdateFrame;
  const stateVector = optionalString(object, "state_vector");
  if (stateVector !== undefined) frame.state_vector = stateVector;
  const warnings = object["warnings"];
  if (warnings !== undefined)
    frame.warnings = asArray(object, "warnings").map((item) => String(item));
  return frame;
}

function parsePresence(object: Record<string, unknown>): PresenceServerFrame {
  const frame: PresenceServerFrame = {
    type: "presence",
    users: asArray(object, "users").map((item) => {
      const entry = asObject(item);
      const state = asString(entry, "state");
      if (state !== "active" && state !== "away") invalid("未知的在线状态：" + state);
      return { user_id: asString(entry, "user_id"), state };
    }),
    at: asString(object, "at"),
  };
  return frame;
}

function parseCursor(object: Record<string, unknown>): CursorServerFrame {
  return {
    type: "cursor",
    user_id: asString(object, "user_id"),
    record_id: asString(object, "record_id"),
    field_id: asString(object, "field_id"),
    offset: asNumber(object, "offset"),
  };
}

function parseViewOp(object: Record<string, unknown>): ViewOpFrame {
  return {
    type: "view_op",
    view_id: asString(object, "view_id"),
    table_id: asString(object, "table_id"),
    version: asNumber(object, "version"),
    config: asObject(object["config"]),
    actor_id: asString(object, "actor_id"),
    at: asString(object, "at"),
  };
}

function parseViewDeleted(object: Record<string, unknown>): ViewDeletedFrame {
  return {
    type: "view_deleted",
    view_id: asString(object, "view_id"),
    table_id: asString(object, "table_id"),
    version: asNumber(object, "version"),
    actor_id: asString(object, "actor_id"),
    at: asString(object, "at"),
  };
}

export function parseServerFrameObject(value: unknown): ServerFrame {
  const object = asObject(value);
  const type = object["type"];
  if (typeof type !== "string") invalid("帧缺少 type");
  switch (type) {
    case "hello":
      return parseHello(object);
    case "op_applied":
    case "record_deleted":
    case "record_restored":
      return parseRecordOp(object);
    case "conflict":
      return parseConflict(object);
    case "error":
      return parseError(object);
    case "ops":
      return parseOps(object);
    case "snapshot_required":
      return parseSnapshotRequired(object);
    case "snapshot":
      return parseSnapshot(object);
    case "text_update":
    case "text_snapshot":
      return parseTextFrame(type, object);
    case "presence":
      return parsePresence(object);
    case "cursor":
      return parseCursor(object);
    case "view_op":
      return parseViewOp(object);
    case "view_deleted":
      return parseViewDeleted(object);
    default:
      throw new ProtocolError("protocol.unknown_type", "未知帧类型：" + type);
  }
}

export function parseServerFrame(raw: string): ServerFrame {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ProtocolError("protocol.invalid_json", "帧不是合法 JSON");
  }
  return parseServerFrameObject(parsed);
}

export function encodeClientFrame(frame: ClientFrame): string {
  if (frame.type === "op") {
    if (!Number.isInteger(frame.base_version)) invalid("base_version 必须是整数");
    if (frame.text_update !== undefined && !isBase64(frame.text_update))
      invalid("text_update 必须是 base64");
  }
  if (
    frame.type === "text_state" &&
    frame.state_vector !== undefined &&
    !isBase64(frame.state_vector)
  ) {
    invalid("state_vector 必须是 base64");
  }
  if (frame.type === "resume" && (!Number.isInteger(frame.since) || frame.since < 0)) {
    invalid("since 必须是非负整数");
  }
  if (frame.type === "cursor" && (!Number.isInteger(frame.offset) || frame.offset < 0)) {
    invalid("offset 必须是非负整数");
  }
  return JSON.stringify(frame);
}
