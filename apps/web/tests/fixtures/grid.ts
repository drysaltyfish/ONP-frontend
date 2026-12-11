import type { CellViewField } from "@/grid/types";

/**
 * 网格 PoC 的 mock 夹具：数据只服务 PoC 与测试。
 * PoC 路由只在开发态挂载，因此这份数据不会进生产包。
 */
export const MOCK_GRID_FIXTURE: {
  seed: number;
  titles: string[];
  statuses: string[];
  fields: CellViewField[];
} = {
  seed: 20261210,
  titles: ["需求评审", "接口联调", "回归测试", "数据迁移", "灰度发布", "故障复盘"],
  statuses: ["待开始", "进行中", "已完成", "已阻塞"],
  fields: [
    { id: "title", name: "标题", kind: "text", options: [] },
    {
      id: "status",
      name: "状态",
      kind: "select",
      options: ["待开始", "进行中", "已完成", "已阻塞"],
    },
    { id: "due", name: "截止日期", kind: "date", options: [] },
    { id: "note", name: "备注", kind: "text", options: [], readOnlyReason: "字段只读：无写权限" },
  ],
};
