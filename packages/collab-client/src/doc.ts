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

  /**
   * 把本地草稿并进当前文档：只替换公共前后缀之间的片段，远端并发插入的字符不被整块覆盖。
   * 这是编辑会话提交时唯一的本地写入口。
   */
  replaceText(next: string): void {
    const target = this.doc.getText("text");
    const current = target.toString();
    if (current === next) return;
    let prefix = 0;
    while (prefix < current.length && prefix < next.length && current[prefix] === next[prefix]) {
      prefix += 1;
    }
    let suffix = 0;
    while (
      suffix < current.length - prefix &&
      suffix < next.length - prefix &&
      current[current.length - 1 - suffix] === next[next.length - 1 - suffix]
    ) {
      suffix += 1;
    }
    const remove = current.length - prefix - suffix;
    const insert = next.slice(prefix, next.length - suffix);
    this.doc.transact(() => {
      if (remove > 0) target.delete(prefix, remove);
      if (insert !== "") target.insert(prefix, insert);
    });
  }

  /** 相对某个状态向量的增量（base64）；提交 op 时带它走字符级合并。 */
  updateSince(stateVector: string): string {
    // 空状态向量表示「什么都没有」：直接给全量。给 Yjs 传空字节会按损坏的状态向量解码。
    const update =
      stateVector === ""
        ? Y.encodeStateAsUpdate(this.doc)
        : Y.encodeStateAsUpdate(this.doc, fromBase64(stateVector));
    return toBase64(update);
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
