import { useState } from "react";

import { Button } from "@/components/ui/button";
import { writeAccess } from "@/grid/access";
import { formatDraftCell } from "@/grid/format";
import type { CellViewField, CellViewRecord } from "@/grid/types";

import { BottomSheet } from "@/features/records/BottomSheet";

export interface CellSheetProps {
  field: CellViewField;
  record: CellViewRecord;
  /** 打开前的焦点落点（触屏点按没有可聚焦锚点时为 null）。 */
  returnFocusTo?: HTMLElement | null;
  onClose: () => void;
  /** 提交的是编辑器草稿的字符串形态；归一化成原始值由字段注册表负责（后续票接入）。 */
  onSubmit: (value: unknown) => void;
}

/**
 * 窄屏单元格弹层：编辑与详情共用同一个容器，只读原因直接写在容器里，不依赖 hover
 * （docs/adr/0008、票 ui-foundation-10）。
 */
export function CellSheet({
  field,
  record,
  returnFocusTo = null,
  onClose,
  onSubmit,
}: CellSheetProps) {
  const [draft, setDraft] = useState(() => formatDraftCell(record.values[field.id] ?? null));
  const access = writeAccess(record, field);

  return (
    <BottomSheet
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={field.name}
      returnFocusTo={returnFocusTo}
    >
      {access.writable ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit(draft);
          }}
        >
          <input
            aria-label={field.name + " 值"}
            className="w-full rounded-md border border-border bg-surface px-2 py-1 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <div className="flex justify-end">
            <Button type="submit" size="sm">
              保存
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-foreground">
            {formatDraftCell(record.values[field.id] ?? null)}
          </p>
          <p className="text-sm text-muted-foreground">{access.reason}</p>
        </div>
      )}
    </BottomSheet>
  );
}
