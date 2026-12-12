import { AppDialogContent } from "@/components/common/AppDialogContent";
import { Dialog, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FieldForm } from "@/features/workspace/FieldForm";
import type { FieldDraft, FieldErrorCopy } from "@/features/workspace/fieldRules";
import type { Field } from "@/lib/contract";

export interface FieldDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 编辑时给当前字段；新建为 null。系统字段不进入这个弹层。 */
  field: Field | null;
  /** 返回 null 表示已提交（由外层关闭弹层），否则返回可读原因。 */
  onSubmit: (draft: FieldDraft) => Promise<FieldErrorCopy | null>;
}

/**
 * 字段表单的独立弹层：表列表页与字段管理面板之外的单点入口用它。
 * 表单本体在 FieldForm——字段管理面板把同一份表单嵌进自己的正文，只保留一层模态。
 */
export function FieldDialog({ open, onOpenChange, field: current, onSubmit }: FieldDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <AppDialogContent aria-describedby={undefined} className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {current === null ? "新建字段" : "编辑字段「" + current.name + "」"}
          </DialogTitle>
        </DialogHeader>
        <FieldForm field={current} onSubmit={onSubmit} onCancel={() => onOpenChange(false)} />
      </AppDialogContent>
    </Dialog>
  );
}
