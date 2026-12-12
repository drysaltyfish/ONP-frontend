import { useId, useState } from "react";

import { AppDialogContent } from "@/components/common/AppDialogContent";
import { COMPACT_CONTROL_CLASS, CONTROL_CLASS } from "@/components/common/controlClass";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

/** 视图选择器的一项：只有 id 与名称，配置由服务端保管。 */
export interface ViewChoice {
  id: string;
  name: string;
}

export interface ViewBarProps {
  views: ViewChoice[];
  currentId: string | null;
  /** 维护请求在飞：全部入口禁用，避免重复提交。 */
  busy: boolean;
  /** 列表或维护失败的原因；为空表示没有要说明的东西。 */
  error: string | null;
  onRetry: () => void;
  onSelect: (viewId: string) => void;
  onCreate: (name: string) => void;
  onRename: (viewId: string, name: string) => void;
  onDelete: (viewId: string) => void;
}

/**
 * 新视图的预填名：后端要求表内名称唯一（docs/views.md「生命周期」），
 * 预填一个没被占用的名字，用户点一次就能建。
 */
function freeViewName(views: ViewChoice[]): string {
  const taken = new Set(views.map((view) => view.name));
  const base = "视图";
  if (!taken.has(base)) return base;
  for (let index = 2; index < 1000; index += 1) {
    const candidate = base + " " + index;
    if (!taken.has(candidate)) return candidate;
  }
  return base;
}

/**
 * 记录页的视图入口：切换、新建表格视图、重命名、删除（票 m2-frontend-06 的「最简入口」）。
 * 展示组件：只收数据与回调，不发请求，也不判断服务端能力（约定第 1 条）。
 * 五种视图类型的完整创建留给 W2 的 12 号票，这里固定建表格视图。
 */
export function ViewBar({
  views,
  currentId,
  busy,
  error,
  onRetry,
  onSelect,
  onCreate,
  onRename,
  onDelete,
}: ViewBarProps) {
  const selectId = useId();
  const nameInputId = useId();
  const [nameDialog, setNameDialog] = useState<"create" | "rename" | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);

  const current = views.find((view) => view.id === currentId) ?? null;
  const hasCurrent = current !== null;
  const canSubmitName = nameDraft.trim() !== "" && !busy;

  const openCreate = () => {
    setNameDraft(freeViewName(views));
    setNameDialog("create");
  };
  const openRename = () => {
    if (current === null) return;
    setNameDraft(current.name);
    setNameDialog("rename");
  };
  const closeNameDialog = () => setNameDialog(null);

  const submitName = () => {
    const name = nameDraft.trim();
    if (name === "" || busy) return;
    if (nameDialog === "create") onCreate(name);
    if (nameDialog === "rename" && current !== null) onRename(current.id, name);
    setNameDialog(null);
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {views.length === 0 ? null : (
        <>
          <Label htmlFor={selectId} className="sr-only">
            视图
          </Label>
          <select
            id={selectId}
            value={currentId ?? ""}
            disabled={busy}
            onChange={(event) => onSelect(event.target.value)}
            className={COMPACT_CONTROL_CLASS + " max-w-40"}
          >
            {views.map((view) => (
              <option key={view.id} value={view.id}>
                {view.name}
              </option>
            ))}
          </select>
        </>
      )}
      <Button variant="outline" size="sm" disabled={busy} onClick={openCreate}>
        新建视图
      </Button>
      <Button variant="outline" size="sm" disabled={busy || !hasCurrent} onClick={openRename}>
        重命名
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={busy || !hasCurrent}
        onClick={() => setDeleteOpen(true)}
      >
        删除
      </Button>
      {error === null ? null : (
        <div role="alert" className="flex items-center gap-2 text-xs text-destructive">
          <span>{error}</span>
          <Button variant="ghost" size="sm" onClick={onRetry}>
            重试
          </Button>
        </div>
      )}

      <Dialog
        open={nameDialog !== null}
        onOpenChange={(open) => {
          if (!open) closeNameDialog();
        }}
      >
        <AppDialogContent aria-describedby={undefined}>
          <DialogTitle>{nameDialog === "rename" ? "重命名视图" : "新建视图"}</DialogTitle>
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              submitName();
            }}
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={nameInputId}>名称</Label>
              <input
                id={nameInputId}
                value={nameDraft}
                onChange={(event) => setNameDraft(event.target.value)}
                className={CONTROL_CLASS}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={closeNameDialog}>
                取消
              </Button>
              <Button type="submit" size="sm" disabled={!canSubmitName}>
                {nameDialog === "rename" ? "保存" : "创建"}
              </Button>
            </div>
          </form>
        </AppDialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AppDialogContent>
          <DialogTitle>删除视图</DialogTitle>
          <DialogDescription>
            {current === null ? "" : "「" + current.name + "」将被删除，记录不受影响。"}
          </DialogDescription>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setDeleteOpen(false)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={busy || current === null}
              onClick={() => {
                if (current !== null) onDelete(current.id);
                setDeleteOpen(false);
              }}
            >
              删除视图
            </Button>
          </div>
        </AppDialogContent>
      </Dialog>
    </div>
  );
}
