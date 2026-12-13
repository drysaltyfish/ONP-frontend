/**
 * 一次性提示（候选 7）：一次失败 / 冲突 / 覆盖只产生一个事件，展示壳按 source+seq 去重。
 *
 * 事件里放的是最终文案：数据层知道后果（是否重取、是否转只读、是否回滚列宽），
 * 展示壳只负责播出。常驻状态（只读原因、模式）不走这里。
 */
export type NoticeSource = "write" | "column";

export interface Notice {
  readonly source: NoticeSource;
  readonly seq: number;
  readonly message: string;
}

/** 一次单元格写入的结果事件；通道按自己的账本递增 seq。 */
export type CellFeedbackKind = "conflict" | "overwritten" | "error" | "forbidden" | "timeout";

export interface CellFeedback {
  readonly seq: number;
  readonly kind: CellFeedbackKind;
  readonly message: string;
}

/** 写入事件 → 提示：原因 + 后果。 */
export function writeNoticeOf(feedback: CellFeedback): Notice {
  return { source: "write", seq: feedback.seq, message: writeNoticeMessage(feedback) };
}

export function writeNoticeMessage(feedback: CellFeedback): string {
  switch (feedback.kind) {
    case "conflict":
      return "写入冲突：" + feedback.message + "，已重新载入当前页";
    case "error":
      return "写入失败：" + feedback.message + "，已重新载入当前页";
    case "forbidden":
      return "写入被拒绝：" + feedback.message + "，本表已转为只读";
    case "overwritten":
      // 覆盖他人修改不是失败：写入已生效，不再说「已重新载入」这种假后果。
      return feedback.message;
    case "timeout":
      return "写入失败：" + feedback.message;
  }
}

/** 列配置写回失败 → 提示：这一次覆盖已回滚。 */
export function columnNotice(seq: number, reason: string): Notice {
  return { source: "column", seq, message: "列设置未保存：" + reason + "，已恢复上一次设置" };
}
