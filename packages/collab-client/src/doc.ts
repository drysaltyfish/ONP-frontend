import * as Y from "yjs";

import { fromBase64, toBase64 } from "./base64";

/**
 * 一个单元格的 Yjs 文档（协议：每个 table, record, field 组合一个文档）。
 * 只暴露协议需要的三件事：应用增量、替换快照、取状态向量。
 */
export class CellTextDoc {
  private doc: Y.Doc;
  private readonly listeners = new Set<(update: string) => void>();

  constructor() {
    this.doc = new Y.Doc();
    this.bind();
  }

  get value(): string {
    return this.doc.getText("text").toString();
  }

  applyUpdate(update: string): void {
    if (update === "") return;
    Y.applyUpdate(this.doc, fromBase64(update));
  }

  replaceWithSnapshot(update: string): void {
    const next = new Y.Doc();
    Y.applyUpdate(next, fromBase64(update));
    this.doc.destroy();
    this.doc = next;
    this.bind();
  }

  stateVector(): string {
    return toBase64(Y.encodeStateVector(this.doc));
  }

  insert(text: string, index?: number): void {
    const target = this.doc.getText("text");
    target.insert(index ?? target.length, text);
  }

  onUpdate(listener: (update: string) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  destroy(): void {
    this.listeners.clear();
    this.doc.destroy();
  }

  private bind(): void {
    this.doc.on("update", (update: Uint8Array) => {
      const encoded = toBase64(update);
      for (const listener of this.listeners) listener(encoded);
    });
  }
}
