import { Columns3Icon } from "lucide-react";

import { AppButton } from "@/components/common/AppButton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** 页面交给展示壳的列菜单动作：业务规则（哪个能点、点了写什么）都在页面里。 */
export interface ColumnMenuActions {
  /** 有隐藏的列，「显示全部列」才有意义。 */
  canShowAll: boolean;
  /** 配置写回在飞：四个入口一起禁用。 */
  busy: boolean;
  onHide: (fieldId: string) => void;
  onShowAll: () => void;
  onMove: (fieldId: string, direction: -1 | 1) => void;
}

export interface ColumnMenuProps {
  /** 列头可读名称：按钮与菜单项都靠它区分是哪一列。 */
  fieldName: string;
  /** 至少保留一列可见，所以只剩这一列时不能再隐藏。 */
  canHide: boolean;
  /** 有隐藏列才需要「显示全部列」。 */
  canShowAll: boolean;
  canMoveLeft: boolean;
  canMoveRight: boolean;
  /** 配置写回在飞：入口禁用，避免连点发出相互覆盖的 PATCH。 */
  busy: boolean;
  onHide: () => void;
  onShowAll: () => void;
  onMoveLeft: () => void;
  onMoveRight: () => void;
}

/**
 * 列头菜单：隐藏此列、显示全部列、左移、右移（票 m2-frontend-08）。
 *
 * 这些菜单项都在改视图配置，属于业务动作，所以它留在 features 里，由页面给回调；
 * 网格只提供列头上的操作位（grid/Grid.tsx 的 columnHeaderAction），内核不认识「隐藏列」。
 */
export function ColumnMenu({
  fieldName,
  canHide,
  canShowAll,
  canMoveLeft,
  canMoveRight,
  busy,
  onHide,
  onShowAll,
  onMoveLeft,
  onMoveRight,
}: ColumnMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <AppButton variant="ghost" size="icon-sm" aria-label={"列操作：" + fieldName}>
          <Columns3Icon aria-hidden="true" />
        </AppButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem disabled={busy || !canHide} onSelect={onHide}>
          隐藏此列
        </DropdownMenuItem>
        <DropdownMenuItem disabled={busy || !canShowAll} onSelect={onShowAll}>
          显示全部列
        </DropdownMenuItem>
        <DropdownMenuItem disabled={busy || !canMoveLeft} onSelect={onMoveLeft}>
          左移
        </DropdownMenuItem>
        <DropdownMenuItem disabled={busy || !canMoveRight} onSelect={onMoveRight}>
          右移
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
