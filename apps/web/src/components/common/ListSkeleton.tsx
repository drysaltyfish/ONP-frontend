export interface ListSkeletonProps {
  /** 占位行数，默认取列表页首屏的一屏。 */
  rows?: number;
}

/**
 * 列表形态的载入骨架：按列表布局占位，加载完成时不跳动（用户故事 6）。
 * 可读文案留在 sr-only 里：视觉是骨架，读屏仍是「加载中」。
 */
export function ListSkeleton({ rows = 3 }: ListSkeletonProps) {
  return (
    <output aria-busy="true" className="flex flex-col gap-2">
      <span className="sr-only">加载中</span>
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          data-slot="skeleton-row"
          className="h-8 animate-pulse rounded-md bg-surface-muted"
        />
      ))}
    </output>
  );
}
