export interface TableSkeletonProps {
  rows?: number;
  columns?: number;
}

/** 表格形态的载入骨架：表头与数据行都占位，网格出现前页面不塌陷。 */
export function TableSkeleton({ rows = 4, columns = 4 }: TableSkeletonProps) {
  return (
    <output aria-busy="true" className="flex flex-col gap-2">
      <span className="sr-only">加载中</span>
      <div aria-hidden="true" className="flex flex-col gap-1">
        <div className="flex gap-1">
          {Array.from({ length: columns }, (_, index) => (
            <div
              key={index}
              data-slot="skeleton-header"
              className="h-6 flex-1 animate-pulse rounded-sm bg-surface-muted"
            />
          ))}
        </div>
        {Array.from({ length: rows }, (_, rowIndex) => (
          <div key={rowIndex} className="flex gap-1">
            {Array.from({ length: columns }, (_, columnIndex) => (
              <div
                key={columnIndex}
                data-slot="skeleton-cell"
                className="h-8 flex-1 animate-pulse rounded-sm bg-surface-muted"
              />
            ))}
          </div>
        ))}
      </div>
    </output>
  );
}
