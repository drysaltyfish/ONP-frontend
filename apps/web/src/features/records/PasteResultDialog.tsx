import { AppDialogContent } from "@/components/common/AppDialogContent";
import { Notice } from "@/components/common/Notice";
import { AppButton } from "@/components/common/AppButton";
import { Dialog, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { PasteReport, PasteWriteError } from "@/hooks/usePasteWrite";
import type { PasteFailure } from "@/lib/paste";

/**
 * 整体失败的后果：与新建、删除同一套说法（约定第 3 条，批量操作必须写后果）。
 * 部分失败不走这里——它要按行说清哪一行没写进去，不能被一句总结盖住。
 */
function errorCopy(error: PasteWriteError): string {
  switch (error.kind) {
    case "forbidden":
      return "粘贴被拒绝：" + error.reason + "，本表已转为只读";
    case "rate_limited":
      return "请求过于频繁：" + error.reason + "，请稍后重试";
    case "conflict":
      return "粘贴冲突：" + error.reason + "，已重新载入当前页";
    default:
      return "粘贴失败：" + error.reason + "，请稍后重试";
  }
}

/** 失败落到哪几行：全或无的批次给区间，单行失败只给一行。 */
function rowRange(failure: PasteFailure): string {
  if (failure.rowTo === undefined || failure.rowTo === failure.row)
    return "第 " + failure.row + " 行";
  return "第 " + failure.row + "–" + failure.rowTo + " 行";
}

/** 一条失败的读法：行号 + （字段）+ 原因。 */
function failureLine(failure: PasteFailure): string {
  const field =
    failure.fieldId === null ? "" : "「" + (failure.fieldName ?? failure.fieldId) + "」";
  return rowRange(failure) + field + "：" + failure.reason;
}

export interface PasteResultDialogProps {
  /** 粘贴结果；null 表示没有结果可看，弹层收起。 */
  report: PasteReport | null;
  onOpenChange: (open: boolean) => void;
}

/**
 * 粘贴结果面板（票 m2-frontend-05）：成功数、跳过列、失败行清单。
 * 两种写入语义分区呈现——更新逐条独立（别的行已保存），新建整批全或无
 * （被拒的那一批一行都没写）；混成一句话会让用户误判要不要重贴。
 */
export function PasteResultDialog({ report, onOpenChange }: PasteResultDialogProps) {
  const updateFailures = report?.failures.filter((failure) => failure.source === "update") ?? [];
  const createFailures = report?.failures.filter((failure) => failure.source === "create") ?? [];
  const skippedLine =
    report === null || report.skipped.length === 0
      ? null
      : "跳过 " +
        report.skipped.length +
        " 列：" +
        report.skipped.map((column) => column.fieldName + "（" + column.reason + "）").join("、");

  return (
    <Dialog open={report !== null} onOpenChange={onOpenChange}>
      <AppDialogContent aria-describedby={undefined}>
        {report === null ? null : (
          <>
            <DialogHeader>
              <DialogTitle>粘贴结果</DialogTitle>
            </DialogHeader>
            <div className="flex flex-col gap-1 text-sm text-foreground">
              <p>{"已更新 " + report.updated + " 行；已新建 " + report.created + " 行"}</p>
              {skippedLine === null ? null : <p>{skippedLine}</p>}
            </div>
            {updateFailures.length === 0 ? null : (
              <section aria-label="更新失败" className="flex flex-col gap-1">
                <h3 className="text-sm font-medium text-foreground">
                  更新：逐条独立，失败的行没有写入，其余行已保存
                </h3>
                <ul className="flex flex-col gap-1 text-sm text-foreground">
                  {updateFailures.map((failure, index) => (
                    <li key={"update-" + failure.row + "-" + (failure.fieldId ?? "") + "-" + index}>
                      {failureLine(failure)}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {createFailures.length === 0 ? null : (
              <section aria-label="新建失败" className="flex flex-col gap-1">
                <h3 className="text-sm font-medium text-foreground">
                  新建：整批全或无，被拒的批次一行都没有写入
                </h3>
                <ul className="flex flex-col gap-1 text-sm text-foreground">
                  {createFailures.map((failure, index) => (
                    <li key={"create-" + failure.row + "-" + (failure.fieldId ?? "") + "-" + index}>
                      {failureLine(failure)}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {report.error === null ? null : (
              <Notice tone="destructive" title={errorCopy(report.error)} />
            )}
            <DialogFooter>
              <AppButton type="button" variant="outline" onClick={() => onOpenChange(false)}>
                关闭
              </AppButton>
            </DialogFooter>
          </>
        )}
      </AppDialogContent>
    </Dialog>
  );
}
