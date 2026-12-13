import { writeAccess } from "./access";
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

/**
 * 会话只记「正在编辑哪一格」与最近一次拒绝原因：草稿是编辑器自己的本地状态，
 * 放进会话会让「哪一格」与「写了什么」两份状态互相漂移。
 */
export interface EditSessionState {
  readonly phase: EditPhase;
  readonly record: CellViewRecord | null;
  readonly field: CellViewField | null;
  readonly recordId: string | null;
  readonly fieldId: string | null;
  /** 最近一次提交被拒的原因；重新输入或再次提交时清空。 */
  readonly rejection: string | null;
}

export type EditCommand =
  | { type: "focus"; record: CellViewRecord | undefined; field: CellViewField | undefined }
  | { type: "begin" }
  | { type: "input" }
  /** 提交值来自编辑器草稿，经字段注册表归一化后由 Grid 传入。 */
  | { type: "submit"; value: unknown }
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
  rejection: null,
};

function idle(): EditStep {
  return { state: IDLE_EDIT_SESSION, intent: null };
}

export function reduceEditSession(state: EditSessionState, command: EditCommand): EditStep {
  switch (command.type) {
    case "focus": {
      // 编辑中的焦点不随点击漂移；失焦会先提交或取消，再重新聚焦。
      if (state.phase === "editing" || state.phase === "submitting") return { state, intent: null };
      const { record, field } = command;
      if (record === undefined || field === undefined) return idle();
      return {
        state: {
          phase: "focused",
          record,
          field,
          recordId: record.id,
          fieldId: field.id,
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
      return { state: { ...state, phase: "editing", rejection: null }, intent: null };
    }
    case "input": {
      // 草稿在编辑器里；这里只需要清掉上一次的拒绝原因，用户一开始打字就不再展示旧原因。
      if (state.phase !== "editing") return { state, intent: null };
      return { state: { ...state, rejection: null }, intent: null };
    }
    case "submit": {
      if (state.phase !== "editing" || state.recordId === null || state.fieldId === null) {
        return { state, intent: null };
      }
      return {
        state: { ...state, phase: "submitting", rejection: null },
        intent: { recordId: state.recordId, fieldId: state.fieldId, value: command.value },
      };
    }
    case "cancel": {
      // 编辑中可以取消；提交在飞时也能取消——被服务端当场判读（field.readonly）的会话
      // 重试没有意义，要立刻收起编辑器让格子按只读原因渲染。
      if (state.phase !== "editing" && state.phase !== "submitting") {
        return { state, intent: null };
      }
      return idle();
    }
    case "accept": {
      if (state.phase !== "submitting") return { state, intent: null };
      return idle();
    }
    case "reject": {
      // 被拒后回到可编辑态：草稿留在编辑器里，用户修改后可以重试。
      // 本地归一化拒绝也走这条：用户看到的都是「这一格没提交，原因是…」，停在同一处改。
      if (state.phase !== "submitting" && state.phase !== "editing") {
        return { state, intent: null };
      }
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

export function rejectionOf(state: EditSessionState): string | null {
  return state.rejection;
}
