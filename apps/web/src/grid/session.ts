import { writeAccess } from "./access";
import { fieldRegistry } from "./fields/registry";
import { formatDraftCell } from "./format";
import type { CellViewField, CellViewRecord } from "./types";

/**
 * 单元格编辑会话：聚焦 → 编辑 → 提交 / 取消 / 被拒 / 回滚。
 * 输入是命令，输出是「下一个状态 + 至多一个提交意图」，本身不持有 React state，
 * 也不认识 DOM；Grid 只负责把事件翻译成命令（docs/agents/frontend-conventions.md 第 13 条）。
 */

/** 提交意图：值已经是注册表归一化后的原始形态，调用方直接交给数据层写回。 */
export interface CellCommitIntent {
  recordId: string;
  fieldId: string;
  value: unknown;
}

export type EditPhase = "idle" | "focused" | "editing" | "submitting";

export interface EditSessionState {
  readonly phase: EditPhase;
  readonly record: CellViewRecord | null;
  readonly field: CellViewField | null;
  readonly recordId: string | null;
  readonly fieldId: string | null;
  /** 进入编辑时的草稿文本；被拒后仍保留，取消时丢弃。 */
  readonly original: string;
  readonly draft: string;
  /** 最近一次提交被拒的原因；重新输入或再次提交时清空。 */
  readonly rejection: string | null;
}

export type EditCommand =
  | { type: "focus"; record: CellViewRecord | undefined; field: CellViewField | undefined }
  | { type: "begin" }
  | { type: "input"; value: string }
  | { type: "submit" }
  | { type: "cancel" }
  | { type: "accept" }
  | { type: "reject"; reason: string };

export interface EditStep {
  readonly state: EditSessionState;
  /** 只有「编辑 → 提交」这一步产出意图；连续提交不会重复产出。 */
  readonly intent: CellCommitIntent | null;
}

export const IDLE_EDIT_SESSION: EditSessionState = {
  phase: "idle",
  record: null,
  field: null,
  recordId: null,
  fieldId: null,
  original: "",
  draft: "",
  rejection: null,
};

function idle(): EditStep {
  return { state: IDLE_EDIT_SESSION, intent: null };
}

/** 原始值 → 编辑器草稿文本：记录值不再保证是字符串，投影规则与文本投影共用一处。 */
function valueOf(record: CellViewRecord, field: CellViewField): unknown {
  return record.values[field.id] ?? null;
}

function draftTextOf(value: unknown): string {
  return formatDraftCell(value);
}

export function reduceEditSession(state: EditSessionState, command: EditCommand): EditStep {
  switch (command.type) {
    case "focus": {
      // 编辑中的焦点不随点击漂移；失焦会先提交或取消，再重新聚焦。
      if (state.phase === "editing" || state.phase === "submitting") return { state, intent: null };
      const { record, field } = command;
      if (record === undefined || field === undefined) return idle();
      const draft = draftTextOf(valueOf(record, field));
      return {
        state: {
          phase: "focused",
          record,
          field,
          recordId: record.id,
          fieldId: field.id,
          original: draft,
          draft,
          rejection: null,
        },
        intent: null,
      };
    }
    case "begin": {
      if (state.phase !== "focused" || state.record === null || state.field === null) {
        return { state, intent: null };
      }
      if (!writeAccess(state.record, state.field).writable) return { state, intent: null };
      return {
        state: { ...state, phase: "editing", draft: state.original, rejection: null },
        intent: null,
      };
    }
    case "input": {
      if (state.phase !== "editing") return { state, intent: null };
      return { state: { ...state, draft: command.value, rejection: null }, intent: null };
    }
    case "submit": {
      if (
        state.phase !== "editing" ||
        state.recordId === null ||
        state.fieldId === null ||
        state.field === null
      ) {
        return { state, intent: null };
      }
      // 草稿是编辑器本地文本，提交前经注册表收敛成后端接受的原始形态（日期 YYYY-MM-DD 等）。
      const value = fieldRegistry.get(state.field.type).normalize(state.draft, state.field);
      return {
        state: { ...state, phase: "submitting", rejection: null },
        intent: { recordId: state.recordId, fieldId: state.fieldId, value },
      };
    }
    case "cancel": {
      if (state.phase !== "editing") return { state, intent: null };
      return idle();
    }
    case "accept": {
      if (state.phase !== "submitting") return { state, intent: null };
      return idle();
    }
    case "reject": {
      // 被拒后回到可编辑态：保留草稿与原因，用户可以修改后重试。
      if (state.phase !== "submitting") return { state, intent: null };
      return {
        state: { ...state, phase: "editing", rejection: command.reason },
        intent: null,
      };
    }
  }
}

export function isEditingSession(state: EditSessionState): boolean {
  return state.phase === "editing";
}

export function editingCell(state: EditSessionState): { recordId: string; fieldId: string } | null {
  if (state.phase !== "editing" && state.phase !== "submitting") return null;
  if (state.recordId === null || state.fieldId === null) return null;
  return { recordId: state.recordId, fieldId: state.fieldId };
}

export function draftOf(state: EditSessionState): string {
  return state.draft;
}

export function rejectionOf(state: EditSessionState): string | null {
  return state.rejection;
}
