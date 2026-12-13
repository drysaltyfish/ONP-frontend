import * as Y from "yjs";
import { describe, expect, it } from "vitest";

import { fromBase64, toBase64 } from "../src/base64";
import { CellTextDoc } from "../src/doc";

function docWith(text: string): string {
  const doc = new Y.Doc();
  doc.getText("text").insert(0, text);
  return toBase64(Y.encodeStateAsUpdate(doc));
}

describe("base64", () => {
  it("往返不丢字节", () => {
    const bytes = new Uint8Array([0, 1, 127, 128, 255]);
    expect(Array.from(fromBase64(toBase64(bytes)))).toEqual([0, 1, 127, 128, 255]);
  });
});

describe("CellTextDoc", () => {
  it("应用增量后能读到文本", () => {
    const doc = new CellTextDoc();
    doc.applyUpdate(docWith("hello"));
    expect(doc.value).toBe("hello");
    doc.destroy();
  });

  it("快照是替换而不是合并", () => {
    const doc = new CellTextDoc();
    doc.applyUpdate(docWith("hello"));
    doc.replaceWithSnapshot(docWith("bye"));
    expect(doc.value).toBe("bye");
    doc.destroy();
  });

  it("空增量按协议忽略", () => {
    const doc = new CellTextDoc();
    doc.applyUpdate(docWith("hello"));
    doc.applyUpdate("");
    expect(doc.value).toBe("hello");
    doc.destroy();
  });

  it("本地插入会产生可发送的增量", () => {
    const doc = new CellTextDoc();
    const updates: string[] = [];
    doc.onUpdate((update) => updates.push(update));
    doc.insert("hi");
    expect(updates).toHaveLength(1);
    const remote = new CellTextDoc();
    remote.applyUpdate(updates[0] ?? "");
    expect(remote.value).toBe("hi");
    doc.destroy();
    remote.destroy();
  });

  it("状态向量可编码且非空", () => {
    const doc = new CellTextDoc();
    doc.applyUpdate(docWith("hello"));
    expect(doc.stateVector().length).toBeGreaterThan(0);
    doc.destroy();
  });

  it("本地草稿只替换变化片段，两个人同时改不同位置不互相覆盖", () => {
    // 两个客户端共享同一份基线（同一批 item id），各自只改一处。
    const base = new Y.Doc();
    base.getText("text").insert(0, "hello world");
    const baseUpdate = toBase64(Y.encodeStateAsUpdate(base));
    const baseVector = toBase64(Y.encodeStateVector(base));

    const alice = new CellTextDoc();
    alice.applyUpdate(baseUpdate);
    const bob = new CellTextDoc();
    bob.applyUpdate(baseUpdate);

    alice.replaceText("hello brave world");
    bob.replaceText("HELLO world");

    const merged = new CellTextDoc();
    merged.applyUpdate(baseUpdate);
    merged.applyUpdate(alice.updateSince(baseVector));
    merged.applyUpdate(bob.updateSince(baseVector));

    expect(merged.value).toContain("brave");
    expect(merged.value).toContain("HELLO");
    merged.destroy();
    alice.destroy();
    bob.destroy();
  });

  it("空状态向量取的增量可应用到空文档", () => {
    const source = new CellTextDoc();
    source.insert("旧值");
    const update = source.updateSince("");
    const target = new CellTextDoc();
    target.applyUpdate(update);
    expect(target.value).toBe("旧值");
    source.destroy();
    target.destroy();
  });
});
