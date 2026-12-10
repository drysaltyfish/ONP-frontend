export interface CellPosition {
  row: number;
  col: number;
}

export interface GridBounds {
  rowCount: number;
  colCount: number;
}

export function clampPosition(position: CellPosition, bounds: GridBounds): CellPosition {
  const maxRow = Math.max(bounds.rowCount - 1, 0);
  const maxCol = Math.max(bounds.colCount - 1, 0);
  return {
    row: Math.min(Math.max(position.row, 0), maxRow),
    col: Math.min(Math.max(position.col, 0), maxCol),
  };
}

export function moveSelection(
  position: CellPosition,
  delta: CellPosition,
  bounds: GridBounds,
): CellPosition {
  return clampPosition({ row: position.row + delta.row, col: position.col + delta.col }, bounds);
}
