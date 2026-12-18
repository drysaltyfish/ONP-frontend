import { writeAccess } from "./access";
import { draftTextOf, fieldRegistry } from "./fields/registry";
import type {
  CellCommitIntent,
  CellCommitResult,
  CellFieldError,
  CellViewField,
  CellViewRecord,
} from "./types";
import { SERVER_FIELD_READ_ONLY_REASON } from "./write";

export type EditSurface = "inline" | "menu" | "sheet";

export interface EditTarget {
  recordId: string;
  fieldId: string;
}

export interface EditSeed {
  record: CellViewRecord;
  field: CellViewField;
}

export type EditSnapshot =
  | { readonly phase: "idle" }
  | {
      readonly phase: "editing" | "submitting" | "rejected" | "readonly";
      readonly target: EditTarget;
      readonly surface: EditSurface;
      readonly draft: unknown;
      readonly error: string | null;
    };

/** 外壳要执行的动作；活动状态本身从快照读取。 */
export type EditEffect =
  | { kind: "accepted"; target: EditTarget }
  | { kind: "focus"; target: EditTarget | "grid"; mode: "grid" | "editor" }
  | { kind: "field-errors"; errors: readonly CellFieldError[] }
  | { kind: "readonly"; fieldIds: readonly string[]; reason: string };

export type EditCommand =
  | { type: "open"; seed: EditSeed; surface: EditSurface }
  | { type: "input"; raw: unknown }
  | { type: "submit"; trigger: "enter" | "blur" | "save"; composing?: boolean }
  | { type: "cancel" }
  | { type: "refresh"; seed: EditSeed | null };

export interface EditSessionOptions {
  /** 提交一格；返回值是数据层的结果，未返回（void）按成功处理。 */
  commit: (intent: CellCommitIntent) => void | CellCommitResult | Promise<void | CellCommitResult>;
  /** 行内 Enter 成功后取下一行同列的种子；没有下一行返回 null。 */
  nextRow?: (current: EditSeed) => EditSeed | null;
}

export interface EditSession {
  getSnapshot: () => EditSnapshot;
  subscribe: (listener: () => void) => () => void;
  /** 注册效果监听器；返回退订函数。 */
  onEffect: (listener: (effect: EditEffect) => void) => () => void;
  dispatch: (command: EditCommand) => void;
}

type Mode = "draft" | "immediate";

type SubmitTrigger = "enter" | "blur" | "save" | "input";

interface Active {
  phase: "editing" | "submitting" | "rejected" | "readonly";
  seed: EditSeed;
  surface: EditSurface;
  mode: Mode;
  draft: unknown;
  /** 最近一次服务端已确认的值（或打开时的服务端值）。 */
  baseline: unknown;
  error: string | null;
}

const IDLE_SNAPSHOT: EditSnapshot = { phase: "idle" };

function isPromiseLike<T>(value: unknown): value is PromiseLike<T> {
  return (
    value !== null &&
    (typeof value === "object" || typeof value === "function") &&
    typeof (value as { then?: unknown }).then === "function"
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message !== "" ? error.message : "提交失败：未知原因";
}

function targetOf(seed: EditSeed): EditTarget {
  return { recordId: seed.record.id, fieldId: seed.field.id };
}

function modeOf(surface: EditSurface, field: CellViewField): Mode {
  if (surface !== "inline") return surface === "menu" ? "immediate" : "draft";
  return fieldRegistry.get(field.type).editControl === "checkbox" ? "immediate" : "draft";
}

function draftOf(surface: EditSurface, field: CellViewField, value: unknown): unknown {
  if (surface === "inline") return draftTextOf(field, value);
  switch (fieldRegistry.get(field.type).editControl) {
    case "multi_option":
      return Array.isArray(value)
        ? value.filter((item): item is string => typeof item === "string")
        : [];
    case "single_option":
      return typeof value === "string" ? value : "";
    case "checkbox":
      return value === true;
    default:
      return draftTextOf(field, value);
  }
}

function isMultiOption(field: CellViewField): boolean {
  return fieldRegistry.get(field.type).editControl === "multi_option";
}

export function createEditSession(options: EditSessionOptions): EditSession {
  let active: Active | null = null;
  let snapshot: EditSnapshot = IDLE_SNAPSHOT;
  let requestId = 0;
  const snapshotListeners = new Set<() => void>();
  const effectListeners = new Set<(effect: EditEffect) => void>();

  function publish(effects: readonly EditEffect[] = []): void {
    if (active === null) {
      snapshot = IDLE_SNAPSHOT;
    } else {
      snapshot = {
        phase: active.phase,
        target: targetOf(active.seed),
        surface: active.surface,
        draft: active.draft,
        error: active.error,
      };
    }
    for (const effect of effects) {
      for (const listener of Array.from(effectListeners)) listener(effect);
    }
    for (const listener of Array.from(snapshotListeners)) listener();
  }

  function end(effects: readonly EditEffect[]): void {
    active = null;
    requestId += 1;
    publish(effects);
  }

  function startCommit(current: Active, trigger: SubmitTrigger): void {
    const field = current.seed.field;
    let value: unknown;
    try {
      value = fieldRegistry.get(field.type).normalize(current.draft, field);
    } catch (error) {
      current.phase = "rejected";
      current.error = errorMessage(error);
      if (current.mode === "immediate") {
        current.draft = draftOf(current.surface, field, current.baseline);
      }
      publish();
      return;
    }

    const token = ++requestId;
    current.phase = "submitting";
    current.error = null;
    publish();

    const target = targetOf(current.seed);
    let outcome;
    try {
      outcome = options.commit({ ...target, value });
    } catch (error) {
      settle(token, current, trigger, value, { ok: false, reason: errorMessage(error) });
      return;
    }
    if (isPromiseLike<CellCommitResult | void>(outcome)) {
      outcome.then(
        (result) => settle(token, current, trigger, value, result),
        (error: unknown) =>
          settle(token, current, trigger, value, { ok: false, reason: errorMessage(error) }),
      );
      return;
    }
    settle(token, current, trigger, value, outcome);
  }

  function finishSuccess(current: Active, trigger: SubmitTrigger, value: unknown): void {
    const origin = targetOf(current.seed);
    const accepted: EditEffect = { kind: "accepted", target: origin };
    current.baseline = value;
    current.error = null;

    if (current.surface === "inline") {
      if (current.mode === "draft" && trigger === "enter") {
        const next = options.nextRow?.(current.seed) ?? null;
        requestId += 1;
        if (
          next === null ||
          !writeAccess(next.record, next.field).writable ||
          fieldRegistry.get(next.field.type).editor !== "inline"
        ) {
          active = null;
          publish([accepted, { kind: "focus", target: origin, mode: "grid" }]);
          return;
        }
        const baseline = next.record.values[next.field.id] ?? null;
        active = {
          phase: "editing",
          seed: next,
          surface: "inline",
          mode: modeOf("inline", next.field),
          draft: draftOf("inline", next.field, baseline),
          baseline,
          error: null,
        };
        publish([accepted, { kind: "focus", target: targetOf(next), mode: "editor" }]);
        return;
      }
      const effects: EditEffect[] =
        current.mode === "immediate" ? [{ kind: "focus", target: origin, mode: "grid" }] : [];
      end([accepted, ...effects]);
      return;
    }

    if (current.surface === "menu" && isMultiOption(current.seed.field)) {
      current.phase = "editing";
      current.draft = value;
      current.error = null;
      publish([accepted]);
      return;
    }

    end([accepted, { kind: "focus", target: origin, mode: "grid" }]);
  }

  function settleFailure(current: Active, result: Exclude<CellCommitResult, { ok: true }>): void {
    const target = targetOf(current.seed);
    const effects: EditEffect[] = [];
    if (result.fieldErrors !== undefined && result.fieldErrors.length > 0) {
      effects.push({ kind: "field-errors", errors: result.fieldErrors });
    }
    const readOnlyFields = result.readOnlyFields ?? [];
    if (readOnlyFields.length > 0) {
      effects.push({
        kind: "readonly",
        fieldIds: readOnlyFields,
        reason: SERVER_FIELD_READ_ONLY_REASON,
      });
    }
    const fieldError = result.fieldErrors?.find(
      (failure) => failure.fieldId === current.seed.field.id,
    );
    const message = fieldError?.message ?? result.reason;

    const serverReadOnly = readOnlyFields.includes(current.seed.field.id);
    const access = writeAccess(current.seed.record, current.seed.field);
    if (serverReadOnly || !access.writable) {
      const reason = serverReadOnly
        ? SERVER_FIELD_READ_ONLY_REASON
        : access.writable
          ? SERVER_FIELD_READ_ONLY_REASON
          : access.reason;
      if (current.surface === "inline") {
        active = null;
        requestId += 1;
        publish([...effects, { kind: "focus", target, mode: "grid" }]);
        return;
      }
      current.phase = "readonly";
      current.error = reason;
      current.draft = draftOf(current.surface, current.seed.field, current.baseline);
      publish(effects);
      return;
    }

    current.phase = "rejected";
    current.error = message;
    if (current.mode === "immediate") {
      current.draft = draftOf(current.surface, current.seed.field, current.baseline);
    }
    publish(effects);
  }

  function settle(
    token: number,
    current: Active,
    trigger: SubmitTrigger,
    value: unknown,
    result: CellCommitResult | void,
  ): void {
    if (token !== requestId || active !== current) return;
    requestId += 1;
    if (result === undefined || result.ok) {
      const access = writeAccess(current.seed.record, current.seed.field);
      if (access.writable) {
        finishSuccess(current, trigger, value);
        return;
      }
      // 提交期间外部把目标置为只读：成功也不继续编辑或进入下一行。
      const accepted: EditEffect = { kind: "accepted", target: targetOf(current.seed) };
      current.baseline = value;
      if (current.surface === "inline") {
        active = null;
        publish([accepted, { kind: "focus", target: targetOf(current.seed), mode: "grid" }]);
        return;
      }
      current.phase = "readonly";
      current.error = access.reason;
      current.draft = draftOf(current.surface, current.seed.field, current.baseline);
      publish([accepted]);
      return;
    }
    settleFailure(current, result);
  }

  function open(seed: EditSeed, surface: EditSurface): void {
    if (active !== null && active.phase === "submitting") return;
    const registration = fieldRegistry.get(seed.field.type);
    if (surface === "inline" && registration.editor !== "inline") return;
    requestId += 1;
    const baseline = seed.record.values[seed.field.id] ?? null;
    const draft = draftOf(surface, seed.field, baseline);
    const access = writeAccess(seed.record, seed.field);
    const mode = modeOf(surface, seed.field);
    if (!access.writable) {
      if (surface === "inline") {
        active = null;
        publish();
        return;
      }
      active = { phase: "readonly", seed, surface, mode, draft, baseline, error: access.reason };
      publish();
      return;
    }
    active = { phase: "editing", seed, surface, mode, draft, baseline, error: null };
    publish();
  }

  function input(raw: unknown): void {
    const current = active;
    if (current === null || current.phase === "submitting" || current.phase === "readonly") return;
    current.draft = raw;
    current.error = null;
    if (current.mode === "immediate") {
      startCommit(current, "input");
      return;
    }
    if (current.phase === "rejected") current.phase = "editing";
    publish();
  }

  function submit(trigger: "enter" | "blur" | "save", composing: boolean): void {
    const current = active;
    if (current === null || current.phase === "submitting" || current.phase === "readonly") return;
    if (composing) return;
    startCommit(current, trigger);
  }

  function cancel(): void {
    const current = active;
    if (current === null) return;
    const origin = targetOf(current.seed);
    end([{ kind: "focus", target: origin, mode: "grid" }]);
  }

  function refresh(seed: EditSeed | null): void {
    const current = active;
    if (current === null) return;
    if (seed === null) {
      end([{ kind: "focus", target: "grid", mode: "grid" }]);
      return;
    }
    current.seed = seed;
    const baseline = seed.record.values[seed.field.id] ?? null;
    current.baseline = baseline;
    if (current.phase === "submitting") return;

    const access = writeAccess(seed.record, seed.field);
    if (current.phase === "readonly") return;
    if (!access.writable) {
      if (current.surface === "inline") {
        const origin = targetOf(seed);
        active = null;
        requestId += 1;
        publish([{ kind: "focus", target: origin, mode: "grid" }]);
        return;
      }
      current.phase = "readonly";
      current.error = access.reason;
      current.draft = draftOf(current.surface, seed.field, baseline);
      publish();
      return;
    }
    if (current.mode === "immediate") {
      current.draft = draftOf(current.surface, seed.field, baseline);
      if (current.phase === "rejected") {
        current.phase = "editing";
        current.error = null;
      }
      publish();
    }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      snapshotListeners.add(listener);
      return () => {
        snapshotListeners.delete(listener);
      };
    },
    onEffect: (listener) => {
      effectListeners.add(listener);
      return () => {
        effectListeners.delete(listener);
      };
    },
    dispatch: (command) => {
      switch (command.type) {
        case "open":
          open(command.seed, command.surface);
          return;
        case "input":
          input(command.raw);
          return;
        case "submit":
          submit(command.trigger, command.composing === true);
          return;
        case "cancel":
          cancel();
          return;
        case "refresh":
          refresh(command.seed);
          return;
      }
    },
  };
}
