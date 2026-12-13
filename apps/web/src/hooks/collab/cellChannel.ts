/**
 * 单元格写入通道（候选 1）：一次提交从「发出」到「结算」只有一个所有者。
 *
 * 连接可承载实时写入时走协同 op，本地先显示草稿，收到 `op_applied` 才确认；
 * 未就绪、被拒或确认超时时退回 REST（PATCH + version）。两条路径产出同一个结果事件，
 * 冲突 / 覆盖 / 失败 / 降级 / 超时只在通道内部记一份，调用方不再拼两套状态。
 *
 * 它不碰 React：传输是注入的 port（生产 apiFetch，测试内存替身），协同提交是注入的窄端口，
 * 记录缓存回写走 recordsCache 的纯函数。会话状态机与重连仍归 `@onp/collab-client` 与连接适配层。
 */
import type { QueryClient } from "@tanstack/react-query";
import type { BridgeEffect, EditingIntent, SubmitResult } from "@onp/collab-client";
import type { paths } from "@onp/api-types";

import { applyCellToPages } from "@/hooks/collab/recordsCache";
import type { ApiTransport } from "@/hooks/transport";
import type { CellCommitResult } from "@/grid/types";
import { cellCommitFailureOf } from "@/grid/write";
import { asApiError } from "@/lib/api";
import type { RecordWrite } from "@/lib/contract";
import { invalidateRecords } from "@/lib/queryKeys";

type RecordResponse =
  paths["/tables/{table_id}/records/{record_id}"]["patch"]["responses"][200]["content"]["application/json"];

/** 等不到确认就退回「失败」：不把编辑器吊在提交态，服务端可能已生效的部分靠重取对齐。 */
const ACK_TIMEOUT_MS = 8_000;

/** 一次提交的结果事件：展示壳只按 kind 决定文案与后果，不再拼两个计数器的序号。 */
export type CellFeedbackKind = "conflict" | "overwritten" | "error" | "forbidden" | "timeout";

export interface CellFeedback {
  readonly seq: number;
  readonly kind: CellFeedbackKind;
  readonly message: string;
}

/** 文本单元格需要的最小 Yjs 能力：桥的 CellTextDoc 结构上满足它。 */
export interface CellTextDraft {
  stateVector(): string;
  replaceText(next: string): void;
  updateSince(stateVector: string): string;
}

/** 协同提交的窄端口：只声明写入通道用到的五件事，不把整个桥交给通道。 */
export interface CellSubmitter {
  submit(intent: EditingIntent): SubmitResult;
  abandon(opId: string): boolean;
  textCell(recordId: string, fieldId: string): CellTextDraft;
  requestText(recordId: string, fieldId: string): void;
  releaseText(recordId: string, fieldId: string): boolean;
}

export interface CellCommitChannelOptions {
  tableId: string;
  queryClient: QueryClient;
  transport: ApiTransport;
  /** 服务端 403 之后记住降级（hooks/useReadOnlyGate.ts）。 */
  rememberReadOnly: (reason: string) => void;
  ackTimeoutMs?: number;
}

/**
 * 一次提交所处的连接环境：由调用方在每次提交时给出，通道不持有 React 状态。
 * 建连前的 null 不会被固化进通道；连接变化时下一次提交自然读到新值。
 */
export interface CellCommitEnv {
  submitter: CellSubmitter | null;
  /** 当前连接是否可承载实时写入（就绪且补齐完成）。 */
  realtime: boolean;
  /** 本表当前的整表只读原因；null 表示可写性未知。 */
  readOnlyReason: string | null;
}

interface PendingWrite {
  resolve: (result: CellCommitResult) => void;
  timer: ReturnType<typeof setTimeout>;
  recordId: string;
  fieldId: string;
}

function textKeyOf(recordId: string, fieldId: string): string {
  return recordId + ":" + fieldId;
}

export class CellCommitChannel {
  private readonly options: CellCommitChannelOptions;
  private readonly ackTimeoutMs: number;
  private readonly pending = new Map<string, PendingWrite>();
  /** 自己发出的 op id：只有自己的确认才知道「覆盖了别人」，远端帧的 op id 不走这个判断。 */
  private readonly ownOps = new Set<string>();
  private readonly textReady = new Set<string>();
  private readonly feedbackListeners = new Set<(feedback: CellFeedback) => void>();
  private readonly noticeListeners = new Set<(notice: string | null) => void>();
  private seq = 0;
  private disposed = false;

  constructor(options: CellCommitChannelOptions) {
    this.options = options;
    this.ackTimeoutMs = options.ackTimeoutMs ?? ACK_TIMEOUT_MS;
  }

  onFeedback(listener: (feedback: CellFeedback) => void): () => void {
    this.feedbackListeners.add(listener);
    return () => {
      this.feedbackListeners.delete(listener);
    };
  }

  onNotice(listener: (notice: string | null) => void): () => void {
    this.noticeListeners.add(listener);
    return () => {
      this.noticeListeners.delete(listener);
    };
  }

  /** 提交一格；返回网格接缝上的结果（成功 / 被拒原因 / 逐字段原因）。 */
  async writeCell(
    env: CellCommitEnv,
    recordId: string,
    version: number | undefined,
    fieldId: string,
    value: unknown,
  ): Promise<CellCommitResult> {
    const readOnly = env.readOnlyReason;
    if (readOnly !== null) return { ok: false, reason: readOnly };
    if (version === undefined) {
      const reason = "记录缺少版本号，无法提交";
      this.feedback("error", reason);
      await this.invalidate();
      return { ok: false, reason };
    }
    const submitter = env.submitter;
    if (!env.realtime || submitter === null) {
      return this.writeViaRest(recordId, version, fieldId, value);
    }

    // 文本单元格：把草稿并进本会话的 Y.Doc，带增量走字符级合并。
    let textUpdate: string | undefined;
    const textKey = textKeyOf(recordId, fieldId);
    if (typeof value === "string" && this.textReady.has(textKey)) {
      const doc = submitter.textCell(recordId, fieldId);
      const vector = doc.stateVector();
      doc.replaceText(value);
      const encoded = doc.updateSince(vector);
      if (encoded !== "") textUpdate = encoded;
    }
    const submitted = submitter.submit({
      recordId,
      fieldId,
      value,
      baseVersion: version,
      ...(textUpdate === undefined ? {} : { textUpdate }),
    });
    if (!submitted.accepted) {
      // 单帧过大或待发队列已满：协同这条路走不通，退回 REST，不让这次编辑丢掉。
      return this.writeViaRest(recordId, version, fieldId, value);
    }

    const opId = submitted.pending.opId;
    // 本地先显示草稿；服务端值在 op_applied / conflict 到达时覆盖。
    applyCellToPages(
      this.options.queryClient,
      this.options.tableId,
      recordId,
      fieldId,
      value,
      undefined,
      false,
    );
    this.notice(null);
    this.ownOps.add(opId);

    return new Promise<CellCommitResult>((resolve) => {
      const timer = setTimeout(() => {
        if (!this.pending.has(opId)) return;
        this.pending.delete(opId);
        this.ownOps.delete(opId);
        submitter.abandon(opId);
        void this.invalidate();
        const reason = "协同确认超时，已重新载入当前页";
        this.feedback("timeout", reason);
        resolve({ ok: false, reason });
      }, this.ackTimeoutMs);
      this.pending.set(opId, { resolve, timer, recordId, fieldId });
    });
  }

  /** 文本编辑会话开始：打开文档并向服务端要一次文本状态。 */
  beginText(env: CellCommitEnv, recordId: string, fieldId: string): void {
    if (!env.realtime || env.submitter === null) return;
    env.submitter.textCell(recordId, fieldId);
    env.submitter.requestText(recordId, fieldId);
  }

  /** 文本编辑会话结束：释放文档，下一次提交回到普通值（段落级合并）。 */
  endText(submitter: CellSubmitter | null, recordId: string, fieldId: string): void {
    this.textReady.delete(textKeyOf(recordId, fieldId));
    submitter?.releaseText(recordId, fieldId);
  }

  /** 把桥翻译出的影响交给通道结算；缓存回写由调用方先走 recordsCache。 */
  handleEffect(effect: BridgeEffect): void {
    switch (effect.kind) {
      case "cell": {
        const own = effect.opId !== undefined && this.ownOps.has(effect.opId);
        if (own && effect.mergeReport?.degraded === true) {
          this.notice(effect.mergeReport.degraded_reason ?? "服务端无法使用字符级合并");
        }
        if (own && effect.opId !== undefined && effect.overwritten === true) {
          this.feedback("overwritten", "已覆盖他人同时提交的修改");
        }
        // 确认已经到达、本帧也应用完：ownOps 的职责到此为止（超时 / 冲突 / 错误各自清理）。
        if (effect.opId !== undefined) this.ownOps.delete(effect.opId);
        return;
      }
      case "text":
        this.textReady.add(textKeyOf(effect.recordId, effect.fieldId));
        return;
      case "acknowledged": {
        const entry = this.pending.get(effect.opId);
        if (entry === undefined) return;
        clearTimeout(entry.timer);
        this.pending.delete(effect.opId);
        entry.resolve({ ok: true });
        return;
      }
      case "conflict": {
        const reason =
          effect.reason === "record_deleted"
            ? "记录已被删除，已从当前页移除"
            : "记录已被他人修改，已显示服务端值";
        for (const [opId, entry] of this.pending) {
          if (entry.recordId !== effect.recordId || entry.fieldId !== effect.fieldId) continue;
          clearTimeout(entry.timer);
          this.pending.delete(opId);
          this.ownOps.delete(opId);
          entry.resolve({ ok: false, reason });
        }
        this.feedback("conflict", reason);
        return;
      }
      case "error": {
        if (effect.opId === undefined) return;
        const entry = this.pending.get(effect.opId);
        if (entry === undefined) return;
        clearTimeout(entry.timer);
        this.pending.delete(effect.opId);
        this.ownOps.delete(effect.opId);
        entry.resolve({ ok: false, reason: effect.message });
        this.feedback("error", effect.message);
        return;
      }
      default:
        return;
    }
  }

  /** 卸载 / 换表：在飞的确认按失败结算，别让编辑会话停在提交态。 */
  dispose(): void {
    this.disposed = true;
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.resolve({ ok: false, reason: "连接已关闭" });
    }
    this.pending.clear();
    this.ownOps.clear();
    this.textReady.clear();
    this.feedbackListeners.clear();
    this.noticeListeners.clear();
  }

  private async writeViaRest(
    recordId: string,
    version: number,
    fieldId: string,
    value: unknown,
  ): Promise<CellCommitResult> {
    const body: RecordWrite = { data: { [fieldId]: value }, version };
    try {
      await this.options.transport<RecordResponse>(
        "/tables/" +
          encodeURIComponent(this.options.tableId) +
          "/records/" +
          encodeURIComponent(recordId),
        { method: "PATCH", body: JSON.stringify(body) },
      );
      this.notice(null);
      await this.invalidate();
      return { ok: true };
    } catch (rawError) {
      const apiError = asApiError(rawError);
      if (apiError.status === 403) {
        this.options.rememberReadOnly(apiError.message);
        this.feedback("forbidden", apiError.message);
      } else if (apiError.status === 409) {
        this.feedback("conflict", apiError.message);
      } else {
        this.feedback("error", apiError.message);
      }
      await this.invalidate();
      // 422 的 details.fields[] 与 field.readonly 在这里翻成网格接缝的逐字段信息。
      return apiError.status === 409 || apiError.status === 403
        ? { ok: false, reason: apiError.message }
        : cellCommitFailureOf(apiError);
    }
  }

  private async invalidate(): Promise<void> {
    await invalidateRecords(this.options.queryClient, this.options.tableId);
  }

  private feedback(kind: CellFeedbackKind, message: string): void {
    if (this.disposed) return;
    this.seq += 1;
    const event: CellFeedback = { seq: this.seq, kind, message };
    for (const listener of this.feedbackListeners) listener(event);
  }

  private notice(message: string | null): void {
    if (this.disposed) return;
    for (const listener of this.noticeListeners) listener(message);
  }
}
