/**
 * 黄金样例：按 ONP-backend 的帧结构转录的服务端帧——帧类型与必填字段取自
 * `internal/collab/frames.go`，记录值取自 `internal/records/model.go`，错误文案取自
 * `internal/collab/session.go`，场景来自协议文档 docs/api/collab-protocol.md 与 `internal/collab` 的测试。
 *
 * 转录口径：字段名与结构照后端；前端不消费的字段（`at`、`created_at`、`updated_at`、
 * `deleted_at`、`fields_omitted`）没有搬进来。协议改形状时这里先红。
 *
 * 每个场景是一串原始 JSON 文本：直接喂给桥，顺带验证 parseServerFrame。
 */

export const TABLE_ID = "01JGZ7Z9K4QW3T5B8N2M6P1RYA";
export const VIEW_ID = "01JGZ7Z9K4QW3T5B8N2M6P1RXC";
export const ACTOR_ID = "01JGZ7Z9K4QW3T5B8N2M6P1RZB";
export const FIELD_ID = "01JGZ7Z9K4QW3T5B8N2M6P1RZC";
export const RECORD_ID = "01JGZ7Z9K4QW3T5B8N2M6P1RZD";
export const OTHER_RECORD_ID = "01JGZ7Z9K4QW3T5B8N2M6P1RZE";
export const THIRD_RECORD_ID = "01JGZ7Z9K4QW3T5B8N2M6P1RZF";
export const SESSION_ID = "01JGZ7Z9K4QW3T5B8N2M6P1RZG";
export const AT = "2026-01-02T03:04:05Z";

/** 协议「建连与握手」：握手成功的第一个服务端帧，seq 是握手瞬间的表序号。 */
export const HELLO_SEQ_12 =
  '{"type":"hello","table_id":"' +
  TABLE_ID +
  '","seq":12,"session_id":"' +
  SESSION_ID +
  '","heartbeat_seconds":20,"resume_max_ops":10000}';

/** 协议「写入语义」：字段级写入生效并广播，merge_report 只在发起者的第一帧里出现。 */
export const OP_APPLIED_MERGED =
  '{"type":"op_applied","seq":13,"record_id":"' +
  RECORD_ID +
  '","field_id":"' +
  FIELD_ID +
  '","value":"a\\nb","previous_value":"a","overwritten":false,"version":7,"actor_id":"' +
  ACTOR_ID +
  '","op_id":"c1","merge_report":{"conflict_count":1,"conflicts":[{"paragraph":1,' +
  '"base":"x","client":"y","server":"z"}]}}';

/** 同一 op 重复投递：返回首次结果与首次 seq，带 duplicate=true，不再分配序号（协议「幂等与错误」）。 */
export const OP_APPLIED_DUPLICATE =
  '{"type":"op_applied","seq":13,"record_id":"' +
  RECORD_ID +
  '","field_id":"' +
  FIELD_ID +
  '","value":"a\\nb","previous_value":"a","overwritten":false,"version":7,"actor_id":"' +
  ACTOR_ID +
  '","op_id":"c1","duplicate":true}';

/** 协议「序号、补齐与快照」：resume 的增量分块，每块 ≤ 500 条，has_more 指示还有。 */
export const OPS_CHUNK_ONE =
  '{"type":"ops","ops":[{"type":"op_applied","seq":13,"record_id":"' +
  RECORD_ID +
  '","field_id":"' +
  FIELD_ID +
  '","value":"b","previous_value":"a","overwritten":true,"version":8,"actor_id":"' +
  ACTOR_ID +
  '"},{"type":"record_deleted","seq":14,"record_id":"' +
  OTHER_RECORD_ID +
  '","version":2,"actor_id":"' +
  ACTOR_ID +
  '"}],"has_more":true}';

export const OPS_CHUNK_TWO =
  '{"type":"ops","ops":[{"type":"record_restored","seq":15,"record_id":"' +
  OTHER_RECORD_ID +
  '","version":3,"actor_id":"' +
  ACTOR_ID +
  '"}],"has_more":false}';

/**
 * 空洞：客户端停在 12，却先收到 15。协议要求客户端发现空洞主动 resume，
 * 补齐的增量里会重复投递 15，客户端按 seq 去重（协议「序号、补齐与快照」）。
 */
export const OP_APPLIED_SEQ_15 =
  '{"type":"op_applied","seq":15,"record_id":"' +
  RECORD_ID +
  '","field_id":"' +
  FIELD_ID +
  '","value":"d","previous_value":"c","overwritten":false,"version":10,"actor_id":"' +
  ACTOR_ID +
  '","op_id":"c9"}';

export const OPS_GAP_FILL =
  '{"type":"ops","ops":[{"type":"op_applied","seq":13,"record_id":"' +
  RECORD_ID +
  '","field_id":"' +
  FIELD_ID +
  '","value":"b","previous_value":"a","overwritten":false,"version":8,"actor_id":"' +
  ACTOR_ID +
  '"},{"type":"op_applied","seq":14,"record_id":"' +
  RECORD_ID +
  '","field_id":"' +
  FIELD_ID +
  '","value":"c","previous_value":"b","overwritten":false,"version":9,"actor_id":"' +
  ACTOR_ID +
  '"},{"type":"op_applied","seq":15,"record_id":"' +
  RECORD_ID +
  '","field_id":"' +
  FIELD_ID +
  '","value":"d","previous_value":"c","overwritten":false,"version":10,"actor_id":"' +
  ACTOR_ID +
  '","op_id":"c9","duplicate":true}],"has_more":false}';

/** 协议「序号、补齐与快照」：增量超出保留窗口，先 snapshot_required 再分块快照。 */
export const SNAPSHOT_REQUIRED = '{"type":"snapshot_required","since":12,"oldest_seq":40}';

/** 快照里的记录就是 records.Record：值是 data 对象，不是 values。 */
export const SNAPSHOT_CHUNK_ONE =
  '{"type":"snapshot","records":[{"id":"' +
  RECORD_ID +
  '","table_id":"' +
  TABLE_ID +
  '","data":{"' +
  FIELD_ID +
  '":"a"},"version":1}],"seq":60,"chunk":1,"total_chunks":2}';

export const SNAPSHOT_CHUNK_TWO =
  '{"type":"snapshot","records":[{"id":"' +
  OTHER_RECORD_ID +
  '","table_id":"' +
  TABLE_ID +
  '","data":{"' +
  FIELD_ID +
  '":"b"},"version":1}],"seq":60,"chunk":2,"total_chunks":2}';

/** 后端测试 TestTwoClientsConvergeOnTheSameCell：并发写入的裁决结果以广播为准。 */
export const OP_APPLIED_LATER =
  '{"type":"op_applied","seq":13,"record_id":"' +
  RECORD_ID +
  '","field_id":"' +
  FIELD_ID +
  '","value":"c","previous_value":"b","overwritten":false,"version":9,"actor_id":"' +
  ACTOR_ID +
  '","op_id":"c2"}';

/** 协议「写入语义」：无法裁决的冲突，reason 只有 record_deleted 与 base_version_ahead。 */
export const CONFLICT_BASE_AHEAD =
  '{"type":"conflict","record_id":"' +
  RECORD_ID +
  '","field_id":"' +
  FIELD_ID +
  '","reason":"base_version_ahead","current_version":9,"current_value":"server"}';

export const CONFLICT_RECORD_DELETED =
  '{"type":"conflict","record_id":"' +
  OTHER_RECORD_ID +
  '","field_id":"' +
  FIELD_ID +
  '","reason":"record_deleted","current_version":4,"current_value":null}';

/**
 * 后端测试 TestUnknownFrameTypeKeepsTheConnection：帧级错误不影响连接。
 * message 是后端原文（internal/collab/session.go 的 "unknown frame type" 加上 details.type）。
 */
export const ERROR_VALIDATION =
  '{"type":"error","code":"validation.invalid","message":"unknown frame type","details":{"type":"nonsense"}}';

/** 协议「幂等与错误」：带 id 的帧级错误关联到那一条提交。 */
export const ERROR_WITH_OP_ID =
  '{"type":"error","code":"validation.invalid","message":"base_version 必须是整数","id":"c3"}';

/** 协议「视图配置通道」：config 永远是整份配置，version 是 views.version，不占表序号。 */
export const VIEW_OP_V7 =
  '{"type":"view_op","view_id":"' +
  VIEW_ID +
  '","table_id":"' +
  TABLE_ID +
  '","version":7,"config":{"row_height":"tall","fields":[{"field":"' +
  FIELD_ID +
  '","hidden":false}],"group":["' +
  FIELD_ID +
  '"],"form":{}},"actor_id":"' +
  ACTOR_ID +
  '","at":"' +
  AT +
  '"}';

export const VIEW_OP_V8 =
  '{"type":"view_op","view_id":"' +
  VIEW_ID +
  '","table_id":"' +
  TABLE_ID +
  '","version":8,"config":{"row_height":"medium","fields":[{"field":"' +
  FIELD_ID +
  '","hidden":true}],"group":["' +
  FIELD_ID +
  '"],"form":{}},"actor_id":"' +
  ACTOR_ID +
  '","at":"' +
  AT +
  '"}';

/** view_deleted 的 version 是删除前的最后版本（删除本身不递增版本）。 */
export const VIEW_DELETED_V8 =
  '{"type":"view_deleted","view_id":"' +
  VIEW_ID +
  '","table_id":"' +
  TABLE_ID +
  '","version":8,"actor_id":"' +
  ACTOR_ID +
  '","at":"' +
  AT +
  '"}';

/** 协议「在线状态、光标与心跳」：按用户聚合，只在变化时广播，不进表序号。 */
export const PRESENCE_ACTIVE =
  '{"type":"presence","users":[{"user_id":"' + ACTOR_ID + '","state":"active"}],"at":"' + AT + '"}';

/** 一个场景就是一串真实帧，按到达顺序排列。 */
export interface GoldenScenario {
  readonly name: string;
  /** 来源：后端协议文档的小节或后端测试用例名。 */
  readonly source: string;
  readonly frames: readonly string[];
}

export const GOLDEN_SCENARIOS: readonly GoldenScenario[] = [
  {
    name: "握手与单条写入",
    source: "协议「建连与握手」「写入语义」",
    frames: [HELLO_SEQ_12, OP_APPLIED_MERGED, OP_APPLIED_DUPLICATE],
  },
  {
    name: "增量分块补齐",
    source: "协议「序号、补齐与快照」（每块 ≤ 500 条，has_more 指示还有）",
    frames: [HELLO_SEQ_12, OPS_CHUNK_ONE, OPS_CHUNK_TWO],
  },
  {
    name: "空洞触发补齐并按序应用",
    source: "协议「序号、补齐与快照」，backend internal/collab/seq_order_test.go",
    frames: [HELLO_SEQ_12, OP_APPLIED_SEQ_15, OPS_GAP_FILL],
  },
  {
    name: "超窗转快照",
    source: "协议「序号、补齐与快照」（窗口外先 snapshot_required 再分块快照）",
    frames: [HELLO_SEQ_12, SNAPSHOT_REQUIRED, SNAPSHOT_CHUNK_ONE, SNAPSHOT_CHUNK_TWO],
  },
  {
    name: "冲突与错误",
    source: "协议「写入语义」「幂等与错误」，backend internal/collab/op_test.go",
    frames: [HELLO_SEQ_12, CONFLICT_BASE_AHEAD, OP_APPLIED_LATER, ERROR_VALIDATION],
  },
  {
    name: "视图配置与删除",
    source: "协议「视图配置通道」，backend internal/collab/view_collab_test.go",
    frames: [HELLO_SEQ_12, VIEW_OP_V7, VIEW_OP_V8, VIEW_DELETED_V8],
  },
  {
    name: "在线状态",
    source: "协议「在线状态、光标与心跳」，backend internal/collab/realtime_test.go",
    frames: [HELLO_SEQ_12, PRESENCE_ACTIVE],
  },
];
