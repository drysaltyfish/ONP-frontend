import { FieldPanel } from "@/components/fields/FieldPanel";
import { useTableFields } from "@/hooks/useTableFields";

export interface FieldManagementProps {
  tableId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * 记录页的字段管理容器（ui-improve-17）：与表列表页共用同一块面板与同一个 hook。
 * 只在打开时挂载——记录页不开面板就不为此取数，页面本身不依赖字段管理的数据。
 * 记录页拿不到表名（面包屑那条数据在 app/ 层），标题退化为「字段」。
 */
export function FieldManagement({ tableId, open, onOpenChange }: FieldManagementProps) {
  const panel = useTableFields(tableId);
  return <FieldPanel {...panel} open={open} onOpenChange={onOpenChange} tableName={null} />;
}
