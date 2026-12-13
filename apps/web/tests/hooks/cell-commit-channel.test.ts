import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BridgeEffect, EditingIntent } from "@onp/collab-client";

import {
  CellCommitChannel,
  type CellCommitEnv,
  type CellFeedback,
  type CellSubmitter,
  type CellTextDraft,
} from "@/hooks/collab/cellChannel";
import type { ApiTransport } from "@/hooks/transport";
import { ApiError } from "@/lib/api";
import { queryKeys } from "@/lib/queryKeys";

const PAGE = queryKeys.recordsPage("tbl-1", { kind: "offset", offset: 0 });

interface Call {
  path: string;
  method: string;
  body: string | null;
}

class FakeTextDoc implements CellTextDraft {
  value = "";
  stateVector(): string {
    return "sv";
  }
  replaceText(next: string): void {
    this.value = next;
  }
  updateSince(): string {
    return "update";
  }
}

function createSubmitter() {
  const intents: EditingIntent[] = [];
  const abandoned: string[] = [];
  const released: string[] = [];
  const requested: string[] = [];
  const docs = new Map<string, FakeTextDoc>();
  let accepted = true;
  let nextId = 0;
  const submitter: CellSubmitter = {
    submit(intent) {
      intents.push(intent);
      if (!accepted) return { accepted: false, reason: "queue-overflow" };
      nextId += 1;
      return {
        accepted: true,
        pending: {
          opId: "op-" + nextId,
          recordId: intent.recordId,
          fieldId: intent.fieldId,
          value: intent.value,
          baseVersion: intent.baseVersion,
        },
      };
    },
    abandon(opId) {
      abandoned.push(opId);
      return true;
    },
    textCell(recordId, fieldId) {
      const key = recordId + ":" + fieldId;
      const existing = docs.get(key);
      if (existing !== undefined) return existing;
      const created = new FakeTextDoc();
      docs.set(key, created);
      return created;
    },
    requestText(recordId, fieldId) {
      requested.push(recordId + ":" + fieldId);
    },
    releaseText(recordId, fieldId) {
      released.push(recordId + ":" + fieldId);
      return docs.delete(recordId + ":" + fieldId);
    },
  };
  return {
    submitter,
    intents,
    abandoned,
    released,
    requested,
    setAccepted: (next: boolean) => {
      accepted = next;
    },
  };
}

function createTransport() {
  const calls: Call[] = [];
  let patchError: ApiError | null = null;
  const transport = (async (path: string, options: { method?: string; body?: string } = {}) => {
    calls.push({
      path,
      method: (options.method ?? "GET").toUpperCase(),
      body: options.body ?? null,
    });
    if (path.includes("/records?")) {
      return {
        items: [{ id: "rec-1", table_id: "tbl-1", version: 3, data: { title: "旧值" } }],
        total: 1,
      };
    }
    if (patchError !== null) throw patchError;
    return { id: "rec-1", table_id: "tbl-1", version: 4, data: { title: "改后" } };
  }) as ApiTransport;
  return {
    transport,
    calls,
    failPatch: (error: ApiError) => {
      patchError = error;
    },
  };
}

interface Harness {
  channel: CellCommitChannel;
  queryClient: QueryClient;
  submitter: ReturnType<typeof createSubmitter>;
  transport: ReturnType<typeof createTransport>;
  feedbacks: CellFeedback[];
  notices: (string | null)[];
  env: () => CellCommitEnv;
  remember: (reason: string) => void;
  setRealtime: (value: boolean) => void;
  setReadOnly: (reason: string | null) => void;
}

function setup(): Harness {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(PAGE, {
    items: [{ id: "rec-1", table_id: "tbl-1", version: 3, data: { title: "旧值" } }],
    total: 1,
  });
  const submitter = createSubmitter();
  const transport = createTransport();
  const feedbacks: CellFeedback[] = [];
  const notices: (string | null)[] = [];
  let realtime = true;
  let readOnly: string | null = null;
  const channel = new CellCommitChannel({
    tableId: "tbl-1",
    queryClient,
    transport: transport.transport,
    rememberReadOnly: (reason) => {
      readOnly = reason;
    },
  });
  channel.onFeedback((event) => feedbacks.push(event));
  channel.onNotice((notice) => notices.push(notice));
  return {
    channel,
    queryClient,
    submitter,
    transport,
    feedbacks,
    notices,
    env: () => ({ submitter: submitter.submitter, realtime, readOnlyReason: readOnly }),
    remember: (reason: string) => {
      readOnly = reason;
    },
    setRealtime: (value: boolean) => {
      realtime = value;
    },
    setReadOnly: (reason: string | null) => {
      readOnly = reason;
    },
  };
}

function write(
  harness: Harness,
  recordId: string,
  version: number | undefined,
  fieldId: string,
  value: unknown,
) {
  return harness.channel.writeCell(harness.env(), recordId, version, fieldId, value);
}

function effect(kind: BridgeEffect["kind"], fields: Record<string, unknown>): BridgeEffect {
  return { kind, ...fields } as BridgeEffect;
}

afterEach(() => {
  vi.useRealTimers();
});

describe("CellCommitChannel", () => {
  it("实时提交：先落草稿，ack 后结算成功", async () => {
    const harness = setup();
    const outcome = write(harness, "rec-1", 3, "title", "改后");

    expect(harness.submitter.intents[0]).toMatchObject({
      recordId: "rec-1",
      fieldId: "title",
      value: "改后",
      baseVersion: 3,
    });
    const page = harness.queryClient.getQueryData(PAGE) as {
      items: { data: Record<string, unknown> }[];
    };
    expect(page.items[0]?.data.title).toBe("改后");

    harness.channel.handleEffect(effect("acknowledged", { opId: "op-1" }));
    await expect(outcome).resolves.toEqual({ ok: true });
    expect(harness.feedbacks).toHaveLength(0);
  });

  it("提交被拒（队列满）时退回 REST，不让这次编辑丢掉", async () => {
    const harness = setup();
    harness.submitter.setAccepted(false);

    const outcome = await write(harness, "rec-1", 3, "title", "改后");

    expect(outcome).toEqual({ ok: true });
    expect(harness.submitter.intents).toHaveLength(1);
    const patch = harness.transport.calls.find((call) => call.method === "PATCH");
    expect(JSON.parse(patch?.body ?? "{}")).toEqual({ data: { title: "改后" }, version: 3 });
  });

  it("确认超时：放弃 op、重取当前页，并给出 timeout 事件", async () => {
    vi.useFakeTimers();
    const harness = setup();
    const outcome = write(harness, "rec-1", 3, "title", "改后");

    await vi.advanceTimersByTimeAsync(8_000);

    await expect(outcome).resolves.toEqual({ ok: false, reason: "协同确认超时，已重新载入当前页" });
    expect(harness.submitter.abandoned).toEqual(["op-1"]);
    expect(harness.feedbacks).toMatchObject([
      { kind: "timeout", message: "协同确认超时，已重新载入当前页" },
    ]);
    expect(harness.queryClient.getQueryState(PAGE)?.isInvalidated).toBe(true);
  });

  it("冲突帧按 (record, field) 结算，并给出 conflict 事件", async () => {
    const harness = setup();
    const outcome = write(harness, "rec-1", 3, "title", "我的值");

    harness.channel.handleEffect(
      effect("conflict", {
        recordId: "rec-1",
        fieldId: "title",
        reason: "base_version_ahead",
        currentVersion: 5,
        currentValue: "他人值",
      }),
    );

    await expect(outcome).resolves.toEqual({
      ok: false,
      reason: "记录已被他人修改，已显示服务端值",
    });
    expect(harness.feedbacks).toMatchObject([
      { kind: "conflict", message: "记录已被他人修改，已显示服务端值" },
    ]);
  });

  it("错误帧按 opId 结算，并给出 error 事件", async () => {
    const harness = setup();
    const outcome = write(harness, "rec-1", 3, "title", "改后");

    harness.channel.handleEffect(
      effect("error", { code: "op.too_large", message: "单帧过大", opId: "op-1" }),
    );

    await expect(outcome).resolves.toEqual({ ok: false, reason: "单帧过大" });
    expect(harness.feedbacks).toMatchObject([{ kind: "error", message: "单帧过大" }]);
  });

  it("自己的 op 覆盖了他人值时给出 overwritten 事件（不是失败）", async () => {
    const harness = setup();
    const outcome = write(harness, "rec-1", 3, "title", "我的值");

    harness.channel.handleEffect(
      effect("cell", {
        recordId: "rec-1",
        fieldId: "title",
        value: "我的值",
        version: 4,
        actorId: "u-1",
        opId: "op-1",
        overwritten: true,
      }),
    );
    harness.channel.handleEffect(effect("acknowledged", { opId: "op-1" }));

    await expect(outcome).resolves.toEqual({ ok: true });
    expect(harness.feedbacks).toMatchObject([
      { kind: "overwritten", message: "已覆盖他人同时提交的修改" },
    ]);
  });

  it("合并降级给出常驻说明，下一次成功提交清空", async () => {
    const harness = setup();
    const outcome = write(harness, "rec-1", 3, "title", "合并值");
    harness.channel.handleEffect(
      effect("cell", {
        recordId: "rec-1",
        fieldId: "title",
        value: "合并值",
        version: 4,
        actorId: "u-1",
        opId: "op-1",
        mergeReport: { degraded: true, degraded_reason: "段落级合并" },
      }),
    );
    expect(harness.notices.at(-1)).toBe("段落级合并");
    harness.channel.handleEffect(effect("acknowledged", { opId: "op-1" }));
    await expect(outcome).resolves.toEqual({ ok: true });

    const next = write(harness, "rec-1", 4, "title", "再改");
    expect(harness.notices.at(-1)).toBeNull();
    harness.channel.handleEffect(effect("acknowledged", { opId: "op-2" }));
    await expect(next).resolves.toEqual({ ok: true });
  });

  it("REST 403 记住整表降级，并给出 forbidden 事件", async () => {
    const harness = setup();
    harness.setRealtime(false);
    harness.transport.failPatch(new ApiError(403, "field.forbidden", "字段不可写"));

    const outcome = await write(harness, "rec-1", 3, "title", "改后");

    expect(outcome).toEqual({ ok: false, reason: "字段不可写" });
    expect(harness.feedbacks).toMatchObject([{ kind: "forbidden", message: "字段不可写" }]);
    // 降级已经记住：下一次提交不再发请求。
    const calls = harness.transport.calls.length;
    const second = await write(harness, "rec-1", 3, "title", "再改");
    expect(second).toEqual({ ok: false, reason: "字段不可写" });
    expect(harness.transport.calls).toHaveLength(calls);
  });

  it("缺 version：直接失败、重取当前页，并给出 error 事件", async () => {
    const harness = setup();
    const outcome = await write(harness, "rec-1", undefined, "title", "改后");

    expect(outcome).toEqual({ ok: false, reason: "记录缺少版本号，无法提交" });
    expect(harness.feedbacks).toMatchObject([{ kind: "error" }]);
    expect(harness.queryClient.getQueryState(PAGE)?.isInvalidated).toBe(true);
  });

  it("文本会话：beginText 要状态，提交带增量；endText 后回到普通值", async () => {
    const harness = setup();
    harness.channel.beginText(harness.env(), "rec-1", "title");
    expect(harness.submitter.requested).toEqual(["rec-1:title"]);

    // 文本帧到达后，这一格才算「可以带增量提交」。
    harness.channel.handleEffect(
      effect("text", { recordId: "rec-1", fieldId: "title", value: "旧值", replaced: false }),
    );
    const withText = write(harness, "rec-1", 3, "title", "旧值改");
    expect(harness.submitter.intents[0]?.textUpdate).toBe("update");
    harness.channel.handleEffect(effect("acknowledged", { opId: "op-1" }));
    await expect(withText).resolves.toEqual({ ok: true });

    harness.channel.endText(harness.env().submitter, "rec-1", "title");
    expect(harness.submitter.released).toEqual(["rec-1:title"]);
    const plain = write(harness, "rec-1", 4, "title", "再改");
    expect(harness.submitter.intents[1]?.textUpdate).toBeUndefined();
    harness.channel.handleEffect(effect("acknowledged", { opId: "op-2" }));
    await expect(plain).resolves.toEqual({ ok: true });
  });

  it("未就绪时直接走 REST（不建 op）", async () => {
    const harness = setup();
    harness.setRealtime(false);

    const outcome = await write(harness, "rec-1", 3, "title", "改后");

    expect(outcome).toEqual({ ok: true });
    expect(harness.submitter.intents).toHaveLength(0);
  });

  it("dispose 结算在飞提交，避免编辑会话停在提交态", async () => {
    const harness = setup();
    const outcome = write(harness, "rec-1", 3, "title", "改后");

    harness.channel.dispose();

    await expect(outcome).resolves.toEqual({ ok: false, reason: "连接已关闭" });
  });
});
