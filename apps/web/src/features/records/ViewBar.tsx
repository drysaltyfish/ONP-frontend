import { CopyIcon, EllipsisIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useId, useState } from "react";

import { AppButton } from "@/components/common/AppButton";
import { AppDialogContent } from "@/components/common/AppDialogContent";
import { CONTROL_CLASS } from "@/components/common/controlClass";
import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { CreateViewDialog } from "@/features/records/CreateViewDialog";
import { creatableViewTypes } from "@/features/records/viewTypes";
import { cn } from "@/lib/cn";
import type { ApiError } from "@/lib/api";
import type { Field, ViewCreateRequest } from "@/lib/contract";

/** 视图选择器的一项：只有 id 与名称，配置由服务端保管。 */
export interface ViewChoice {
  id: string;
  name: string;
}

export interface ViewBarProps {
  /** 全部视图（含尚未启用渲染器的类型）：选择器按服务端列表原样给出。 */
  views: ViewChoice[];
  /** 表级字段列表：新建看板 / 日历 / 甘特时选配置字段（候选类型来自 viewTypes 注册表）。 */
  fields: readonly Field[];
  currentId: string | null;
  /** 维护请求在飞：全部入口禁用，避免重复提交。 */
  busy: boolean;
  /** 列表或维护失败的原因；为空表示没有要说明的东西。 */
  error: string | null;
  onRetry: () => void;
  onSelect: (viewId: string) => void;
  /** 按注册表构造的请求体创建视图；失败原因交回创建弹层（含 422 的逐项原因）。 */
  onCreate: (body: ViewCreateRequest) => Promise<ApiError | null>;
  onDuplicate: (viewId: string) => void;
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
 * 记录页的视图入口：标签条切换、按类型新建、维护动作收进「视图操作」菜单（票 m2-frontend-06 / 12）。
 * 展示组件：只收数据与回调，不发请求，也不判断服务端能力（约定第 1 条）。
 * 类型与配置项来自 viewTypes 注册表，这里不写第二份类型分支。
 */
export function ViewBar({
  views,
  fields,
  currentId,
  busy,
  error,
  onRetry,
  onSelect,
  onCreate,
  onDuplicate,
  onRename,
  onDelete,
}: ViewBarProps) {
  const renameInputId = useId();
  const deleteReasonId = useId();
  const [createOpen, setCreateOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);

  const current = views.find((view) => view.id === currentId) ?? null;
  const hasCurrent = current !== null;
  const canSubmitRename = renameDraft.trim() !== "" && !busy;
  // 删除要保持至少一个活跃视图（服务端 409 view.last_view 的界面提示）；按钮状态只是提示，服务端仍是边界。
  const canDelete = hasCurrent && views.length > 1;

  const openRename = () => {
    if (current === null) return;
    setRenameDraft(current.name);
    setRenameOpen(true);
  };
  const submitRename = () => {
    const name = renameDraft.trim();
    if (name === "" || busy || current === null) return;
    onRename(current.id, name);
    setRenameOpen(false);
  };

  return (
    <div className="flex flex-wrap items-center gap-1">
      {views.length === 0 ? null : (
        <div
          role="tablist"
          aria-label="视图"
          className="flex max-w-full items-center gap-0.5 overflow-x-auto"
        >
          {views.map((view) => {
            const selected = view.id === currentId;
            return (
              <button
                key={view.id}
                type="button"
                role="tab"
                aria-selected={selected}
                disabled={busy}
                onClick={() => onSelect(view.id)}
                className={cn(
                  "shrink-0 rounded-sm border-b-2 px-2 py-1 text-sm whitespace-nowrap transition-colors duration-fast focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50",
                  selected
                    ? "border-primary font-medium text-primary"
                    : "border-transparent text-muted-foreground hover:bg-surface-hover hover:text-foreground active:bg-surface-pressed",
                )}
              >
                {view.name}
              </button>
            );
          })}
        </div>
      )}
      <AppButton
        variant="ghost"
        size="icon-sm"
        aria-label="新建视图"
        disabled={busy}
        onClick={() => setCreateOpen(true)}
      >
        <PlusIcon aria-hidden="true" />
      </AppButton>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <AppButton variant="ghost" size="icon-sm" aria-label="视图操作" disabled={busy}>
            <EllipsisIcon aria-hidden="true" />
          </AppButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            disabled={!hasCurrent}
            onSelect={() => {
              if (current !== null) onDuplicate(current.id);
            }}
          >
            <CopyIcon aria-hidden="true" />
            复制视图
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!hasCurrent} onSelect={openRename}>
            <PencilIcon aria-hidden="true" />
            重命名
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            disabled={!canDelete}
            aria-describedby={canDelete ? undefined : deleteReasonId}
            onSelect={() => setDeleteOpen(true)}
          >
            <Trash2Icon aria-hidden="true" />
            删除
          </DropdownMenuItem>
          {/* 禁用原因在菜单里常驻可见：ADR-0008 要求不依赖 hover，读屏通过 aria-describedby 拿到它。 */}
          {canDelete ? null : (
            <span id={deleteReasonId} className="px-1.5 py-1 text-xs text-muted-foreground">
              至少保留一个视图
            </span>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {error === null ? null : (
        <div role="alert" className="flex items-center gap-2 text-xs text-destructive">
          <span>{error}</span>
          <AppButton variant="ghost" size="sm" onClick={onRetry}>
            重试
          </AppButton>
        </div>
      )}

      {createOpen ? (
        <CreateViewDialog
          types={creatableViewTypes()}
          defaultName={freeViewName(views)}
          fields={fields}
          onClose={() => setCreateOpen(false)}
          onSubmit={onCreate}
        />
      ) : null}

      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <AppDialogContent aria-describedby={undefined}>
          <DialogTitle>重命名视图</DialogTitle>
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              submitRename();
            }}
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={renameInputId}>名称</Label>
              <input
                id={renameInputId}
                value={renameDraft}
                onChange={(event) => setRenameDraft(event.target.value)}
                className={CONTROL_CLASS}
              />
            </div>
            <div className="flex justify-end gap-2">
              <AppButton
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setRenameOpen(false)}
              >
                取消
              </AppButton>
              <AppButton type="submit" size="sm" disabled={!canSubmitRename}>
                保存
              </AppButton>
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
            <AppButton variant="outline" size="sm" onClick={() => setDeleteOpen(false)}>
              取消
            </AppButton>
            <AppButton
              size="sm"
              disabled={busy || current === null}
              onClick={() => {
                if (current !== null) onDelete(current.id);
                setDeleteOpen(false);
              }}
            >
              删除视图
            </AppButton>
          </div>
        </AppDialogContent>
      </Dialog>
    </div>
  );
}
