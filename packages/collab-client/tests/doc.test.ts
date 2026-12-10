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
});
