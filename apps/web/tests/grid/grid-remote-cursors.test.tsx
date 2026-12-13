import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Grid } from "@/grid/Grid";
import type { CellViewField, CellViewRecord } from "@/grid/types";

const FIELDS: CellViewField[] = [{ id: "f-1", name: "标题", type: "text", options: [] }];
const RECORDS: CellViewRecord[] = [{ id: "rec-1", values: { "f-1": "值" } }];

describe("网格的远端光标层", () => {
  it("他人在某一格时画出光标框，并带可读的用户标识", () => {
    render(
      <Grid
        fields={FIELDS}
        records={RECORDS}
        onCellCommit={() => {}}
        remoteCursors={(recordId, fieldId) =>
          recordId === "rec-1" && fieldId === "f-1" ? ["u-1"] : undefined
        }
      />,
    );

    expect(screen.getByTitle("协作者：u-1")).toBeInTheDocument();
  });

  it("没有远端光标时不画框", () => {
    render(<Grid fields={FIELDS} records={RECORDS} onCellCommit={() => {}} />);
    expect(screen.queryByTitle(/协作者/)).toBeNull();
  });

  it("选区变化把当前格交给调用方（用于上报自己的光标）", () => {
    const onCellCursor = vi.fn<(recordId: string, fieldId: string) => void>();
    render(
      <Grid
        fields={FIELDS}
        records={RECORDS}
        onCellCommit={() => {}}
        onCellCursor={onCellCursor}
      />,
    );
    expect(onCellCursor).toHaveBeenCalledWith("rec-1", "f-1");
  });
});
