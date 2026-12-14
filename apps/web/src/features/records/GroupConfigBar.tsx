import { LayersIcon } from "lucide-react";
import { useId, useState } from "react";

import { AppDialogContent } from "@/components/common/AppDialogContent";
import { CONTROL_CLASS } from "@/components/common/controlClass";
import { AppButton } from "@/components/common/AppButton";
import { Dialog, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  addGroupField,
  type GroupFieldCandidate,
  MAX_GROUP_FIELDS,
  replaceGroupField,
  withoutGroupField,
} from "@/features/records/groupConfig";

export interface GroupConfigProps {
  /** 可分组字段（类型可枚举，已由页面按注册表白名单过滤）。 */
  fields: readonly GroupFieldCandidate[];
  /** 当前分组维度（字段 id，最多两个）。 */
  group: readonly string[];
  /** 配置写回在飞：入口与应用按钮禁用，避免重复提交。 */
  busy: boolean;
  /** 应用分组：空数组表示清空本节（后端整节替换，写 []）。 */
  onApply: (group: string[]) => void;
}

/**
 * 表格工具栏的分组入口（票 17 补 W2 界面缺口）：最多两个可枚举字段。
 * 配置是服务端视图的唯一权威，这里只产出「下一份 group 小节」交给页面写回。
 */
export function GroupConfigBar({ fields, group, busy, onApply }: GroupConfigProps) {
  const [open, setOpen] = useState(false);
  const reasonId = useId();
  const canGroup = fields.length > 0;

  return (
    <>
      <AppButton
        variant={group.length > 0 ? "secondary" : "ghost"}
        size="sm"
        disabled={busy || !canGroup}
        aria-describedby={canGroup ? undefined : reasonId}
        onClick={() => setOpen(true)}
      >
        <LayersIcon aria-hidden="true" />
        分组
      </AppButton>
      {/* 禁用原因常驻可见：ADR-0008 要求不依赖 hover。 */}
      {canGroup ? null : (
        <span id={reasonId} className="text-xs text-muted-foreground">
          没有可分组的字段
        </span>
      )}
      {open ? (
        <GroupConfigDialog
          fields={fields}
          group={group}
          busy={busy}
          onClose={() => setOpen(false)}
          onApply={(next) => {
            onApply(next);
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

interface GroupConfigDialogProps {
  fields: readonly GroupFieldCandidate[];
  group: readonly string[];
  busy: boolean;
  onClose: () => void;
  onApply: (group: string[]) => void;
}

/** 草稿是弹层本地状态：只有「应用」才把整份维度交给页面，中途改动不产生请求。 */
function GroupConfigDialog({ fields, group, busy, onClose, onApply }: GroupConfigDialogProps) {
  const [draft, setDraft] = useState<string[]>(() => [...group]);
  const idBase = useId();
  const used = new Set(draft);
  const nextFree = fields.find((candidate) => !used.has(candidate.id));
  const canAdd = draft.length < MAX_GROUP_FIELDS && nextFree !== undefined;

  /** 某一行的候选：当前值本身 + 没被别的维度用过的字段。 */
  const optionsFor = (index: number) =>
    fields.filter((candidate) => candidate.id === draft[index] || !used.has(candidate.id));

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <AppDialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>分组</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          {draft.map((fieldId, index) => {
            const inputId = idBase + "-" + String(index);
            return (
              <div key={index} className="flex flex-col gap-1.5">
                <Label htmlFor={inputId}>{"分组字段 " + String(index + 1)}</Label>
                <select
                  id={inputId}
                  value={fieldId}
                  disabled={busy}
                  onChange={(event) => {
                    const next = event.target.value;
                    setDraft((current) =>
                      next === ""
                        ? withoutGroupField(current, index)
                        : replaceGroupField(current, index, next, fields),
                    );
                  }}
                  className={CONTROL_CLASS}
                >
                  <option value="">不分组</option>
                  {optionsFor(index).map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.name}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
          <div className="flex">
            <AppButton
              type="button"
              variant="outline"
              size="sm"
              disabled={busy || !canAdd}
              onClick={() => {
                if (nextFree === undefined) return;
                setDraft((current) => addGroupField(current, nextFree.id, fields));
              }}
            >
              添加分组
            </AppButton>
          </div>
        </div>
        <DialogFooter>
          <AppButton type="button" variant="outline" size="sm" onClick={onClose}>
            取消
          </AppButton>
          <AppButton
            type="button"
            variant="outline"
            size="sm"
            disabled={busy || draft.length === 0}
            onClick={() => setDraft([])}
          >
            清除分组
          </AppButton>
          <AppButton type="button" size="sm" disabled={busy} onClick={() => onApply(draft)}>
            应用
          </AppButton>
        </DialogFooter>
      </AppDialogContent>
    </Dialog>
  );
}
