import { useState } from "react";

import { AppDialogContent } from "@/components/common/AppDialogContent";
import { Notice } from "@/components/common/Notice";
import { AppButton } from "@/components/common/AppButton";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { DeleteRecordResult } from "@/hooks/useRecordMutations";

/** 删除的后果（约定第 3 条：删除必须写后果）。后端是软删，30 天内可恢复。 */
const DELETE_CONSEQUENCE = "记录会被归档，30 天内可恢复。";

export interface DeleteRecordDialogProps {
  open: boolean;
  /** 记录的可读标识：主字段值；没有主字段时退回记录 id。 */
  label: string;
  onOpenChange: (open: boolean) => void;
  /** 删除请求；成功由弹层自己关闭，失败留在原地显示原因并可重试。 */
  onConfirm: () => Promise<DeleteRecordResult>;
}

/**
 * 删除原因：409 已重取当前页、429 可原地重试、403 已把整表切成只读。
 * 失败时弹层不关闭——用户需要看到原因，也需要能再按一次。
 */
function failureCopy(result: Extract<DeleteRecordResult, { ok: false }>): string {
  switch (result.kind) {
    case "conflict":
      return "删除冲突：" + result.reason + "，已重新载入当前页";
    case "rate_limited":
      return "请求过于频繁：" + result.reason + "，请稍后重试";
    case "forbidden":
      return "删除被拒绝：" + result.reason + "，本表已转为只读";
    default:
      return "删除失败：" + result.reason + "，请稍后重试";
  }
}

/** 删除确认：标题带记录标识，正文写清后果（票 m2-frontend-04）。 */
export function DeleteRecordDialog({
  open,
  label,
  onOpenChange,
  onConfirm,
}: DeleteRecordDialogProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setError(null);
      setPending(false);
    }
    onOpenChange(next);
  };

  const confirm = async () => {
    setPending(true);
    setError(null);
    try {
      const result = await onConfirm();
      if (result.ok) {
        handleOpenChange(false);
        return;
      }
      setError(failureCopy(result));
    } catch (failure) {
      setError(
        failure instanceof Error && failure.message !== "" ? failure.message : "删除失败：未知原因",
      );
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <AppDialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{label === "" ? "删除记录" : "删除「" + label + "」"}</DialogTitle>
        </DialogHeader>
        <DialogDescription>{DELETE_CONSEQUENCE}</DialogDescription>
        {error === null ? null : <Notice tone="destructive" title={error} />}
        <DialogFooter>
          <AppButton type="button" variant="outline" onClick={() => handleOpenChange(false)}>
            取消
          </AppButton>
          <AppButton type="button" variant="destructive" disabled={pending} onClick={confirm}>
            删除
          </AppButton>
        </DialogFooter>
      </AppDialogContent>
    </Dialog>
  );
}
