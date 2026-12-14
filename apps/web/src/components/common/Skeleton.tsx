export type SkeletonVariant = "list" | "table";

export interface SkeletonProps {
  /** 占位形态：列表（工作台与表列表）或表格（记录页）。 */
  variant: SkeletonVariant;
  /** 占位行数；缺省按形态给（列表一屏三行、表格四行）。 */
  rows?: number;
  /** 表格形态的占位列数；列表形态忽略。 */
  columns?: number;
}

const DEFAULT_ROWS: Record<SkeletonVariant, number> = { list: 3, table: 4 };
const DEFAULT_COLUMNS = 4;

/**
 * 载入骨架：列表与表格两种形态共用一个件（票 ui-foundation-14 第 10 条）。
 *
 * 两个形态当初各是一个单一消费者的组件，按 docs/adr/0003 的上升规则本来不该留在 components/；
 * 合并之后骨架有了两个消费者，差异只剩「有没有表头」这一处排布，于是留在跨域展示层。
 * 可读文案留在 sr-only 里：视觉是骨架，读屏只有一行「加载中」，占位块对辅助技术隐藏。
 */
export function Skeleton({
  variant,
  rows = DEFAULT_ROWS[variant],
  columns = DEFAULT_COLUMNS,
}: SkeletonProps) {
  return (
    <output aria-busy="true" className="flex flex-col gap-2">
      <span className="sr-only">加载中</span>
      {/* 占位块整行一块、彼此不贴边：与真实行高对齐，载入完成时不会跳一下。 */}
      <div aria-hidden="true" className="flex flex-col gap-1.5">
        {variant === "table" ? (
          <div className="flex gap-3">
            {Array.from({ length: columns }, (_, index) => (
              <div key={index} className="h-6 flex-1 animate-pulse rounded-sm bg-surface-muted" />
            ))}
          </div>
        ) : null}
        {Array.from({ length: rows }, (_, rowIndex) => (
          <div key={rowIndex} className="flex gap-3">
            {Array.from({ length: variant === "table" ? columns : 1 }, (_, columnIndex) => (
              <div
                key={columnIndex}
                className="h-8 flex-1 animate-pulse rounded-sm bg-surface-muted"
              />
            ))}
          </div>
        ))}
      </div>
    </output>
  );
}
