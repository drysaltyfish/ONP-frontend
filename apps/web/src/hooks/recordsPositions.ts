/**
 * 分页位置账本（候选 6）：当前页与累积页共用同一份「位置 + 查询形状」打标。
 *
 * 「这些位置属于哪个网格、哪个查询形状」是 W3 之前最有价值的一条纪律：形状一变就回到第一页，
 * 旧游标与偏移都不再作数。当前页只是账本的一种视图（取首项、翻页替换），累积页是另一种
 * （追加没加载过的偏移）。两种取数不再各写一份 tag，也不再互相 import。
 */
import { useCallback, useMemo, useState } from "react";

import type { RecordsPosition } from "@/lib/queryKeys";

const FIRST_PAGE: RecordsPosition = { kind: "offset", offset: 0 };

export interface RecordsPositionsOptions {
  /** 位置所属的网格（表或视图）：换网格即回第一页。 */
  scope: string;
  /** 查询形状（筛选 + 排序 + 分组）：它一变，位置作废。 */
  revision: string;
}

export interface RecordsPositionsState {
  /** 账本里的位置；至少一页。 */
  positions: RecordsPosition[];
  /** 当前页视图：取首项。 */
  position: RecordsPosition;
  /** 当前页模式：翻页替换首项。 */
  replace: (position: RecordsPosition) => void;
  /** 累积页模式：追加没加载过的偏移。 */
  append: (position: RecordsPosition) => void;
}

function samePosition(left: RecordsPosition, right: RecordsPosition): boolean {
  if (left.kind === "offset") return right.kind === "offset" && left.offset === right.offset;
  return right.kind === "cursor" && left.cursor === right.cursor;
}

export function useRecordsPositions({
  scope,
  revision,
}: RecordsPositionsOptions): RecordsPositionsState {
  const [tagged, setTagged] = useState(() => ({ scope, revision, positions: [FIRST_PAGE] }));
  // 打标不匹配就回第一页：不 setState、不改缓存，只是这次渲染用第一页的键与参数。
  // 记忆化让「同一份位置列表」的引用稳定，调用方的 useCallback 依赖不被每个渲染的新数组带走。
  const positions = useMemo(
    () =>
      tagged.scope === scope && tagged.revision === revision ? tagged.positions : [FIRST_PAGE],
    [revision, scope, tagged],
  );

  const replace = useCallback(
    (position: RecordsPosition) => {
      setTagged({ scope, revision, positions: [position] });
    },
    [revision, scope],
  );

  const append = useCallback(
    (position: RecordsPosition) => {
      // 函数式更新：同一帧里连点两次也只会追加同一页（已存在的位置不再订阅第二份）。
      setTagged((current) => {
        const base =
          current.scope === scope && current.revision === revision
            ? current.positions
            : [FIRST_PAGE];
        if (base.some((item) => samePosition(item, position))) return current;
        return { scope, revision, positions: [...base, position] };
      });
    },
    [revision, scope],
  );

  return { positions, position: positions[0] ?? FIRST_PAGE, replace, append };
}
