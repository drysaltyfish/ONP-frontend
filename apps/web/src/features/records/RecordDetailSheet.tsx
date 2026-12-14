import { AppButton } from "@/components/common/AppButton";
import { AppDialogContent } from "@/components/common/AppDialogContent";
import { Dialog, DialogClose, DialogTitle } from "@/components/ui/dialog";
import { recordTitle } from "@/features/records/recordTitle";
import { fieldRegistry } from "@/grid/fields/registry";
import type { CellViewField, CellViewRecord } from "@/grid/types";

export interface RecordDetailSheetProps {
  record: CellViewRecord;
  /** 当前视图可见的字段（已按视图配置排序与过滤）。 */
  fields: readonly CellViewField[];
  /** 主字段 id：标题用它；正文里不再重复这一行。 */
  primaryFieldId: string | null;
  onClose: () => void;
}

/**
 * 记录详情浮窗（票 ui-improve-13）：点看板卡片后浮在内容之上的一张卡片，
 * 不是贴边的抽屉——它是「看一眼这条记录」，不是常驻的第二栏。
 * 只投影当前视图可见的字段，值与网格共用字段注册表；编辑仍走表格与单元格入口。
 */
export function RecordDetailSheet({
  record,
  fields,
  primaryFieldId,
  onClose,
}: RecordDetailSheetProps) {
  const primaryField =
    primaryFieldId === null ? null : (fields.find((field) => field.id === primaryFieldId) ?? null);
  const title = recordTitle(record, primaryField);
  // 主字段已经是标题，正文不再重复；其余字段按当前视图顺序铺开。
  const bodyFields = fields.filter((field) => field.id !== primaryFieldId);

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <AppDialogContent aria-describedby={undefined} className="sm:max-w-lg">
        <div className="flex items-center justify-between gap-2">
          <DialogTitle className="min-w-0 truncate">{title}</DialogTitle>
          <DialogClose asChild>
            <AppButton variant="ghost" size="sm">
              关闭
            </AppButton>
          </DialogClose>
        </div>
        {/*
          设计 token 例外：浮窗正文按视口高度封顶。token 是设计刻度（间距 / 字号 / 行高），
          视口比例不在刻度里；字段多时要能滚动，而不是把浮窗撑出屏幕。
            design-token-exception: 视口比例不属设计刻度，记录详情需要滚动
        */}
        <dl className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto pr-1">
          {bodyFields.map((field) => (
            <div key={field.id} className="flex flex-col gap-0.5">
              <dt className="text-xs text-tertiary-foreground">{field.name}</dt>
              <dd className="text-sm text-foreground">
                {fieldRegistry.get(field.type).render(record.values[field.id] ?? null, field)}
              </dd>
            </div>
          ))}
        </dl>
      </AppDialogContent>
    </Dialog>
  );
}
