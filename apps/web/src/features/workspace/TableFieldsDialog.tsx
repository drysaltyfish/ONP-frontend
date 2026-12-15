import { FieldPanel } from "@/components/fields/FieldPanel";
import { useTableFields } from "@/hooks/useTableFields";

export interface TableFieldsDialogProps {
  tableId: string;
  tableName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * 表列表页的字段管理容器（票 m2-frontend-10）：把 hooks 的结果接到展示面板上。
 * 表列表页只在选中某张表时挂载它——hooks 因此不会为「还没选表」发请求。
 * 记录页用的是同一个面板与同一个 hook，只是容器不同（工具栏按钮打开）。
 */
export function TableFieldsDialog({
  tableId,
  tableName,
  open,
  onOpenChange,
}: TableFieldsDialogProps) {
  const panel = useTableFields(tableId);
  return <FieldPanel {...panel} open={open} onOpenChange={onOpenChange} tableName={tableName} />;
}
