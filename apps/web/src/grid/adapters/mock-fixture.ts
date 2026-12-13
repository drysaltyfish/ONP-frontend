import type { CellViewField } from "../types";

/**
 * 网格 PoC 的 mock 夹具：数据只服务 PoC 与测试。
 * 它属于网格模块的 adapter，不属于测试目录——生产源码不得 import tests/（约定第 1 条与第 6 条）。
 */
export const MOCK_GRID_FIXTURE: {
  seed: number;
  titles: string[];
  statuses: string[];
  fields: CellViewField[];
} = {
  seed: 20261210,
  titles: ["需求评审", "接口联调", "回归测试", "数据迁移", "灰度发布", "故障复盘"],
  // 记录里存选项 ID（与后端一致），名称只在字段声明的 options 里。
  statuses: ["o1", "o2", "o3", "o4"],
  // 列宽属于视图模型：PoC 的字段名只出现在这里，网格内核不认识它们。
  fields: [
    { id: "title", name: "标题", type: "text", options: [], width: 280 },
    {
      id: "status",
      name: "状态",
      type: "single_select",
      options: [
        { id: "o1", name: "待开始" },
        { id: "o2", name: "进行中" },
        { id: "o3", name: "已完成" },
        { id: "o4", name: "已阻塞" },
      ],
      width: 140,
    },
    { id: "due", name: "截止日期", type: "date", options: [], width: 160 },
    {
      id: "note",
      name: "备注",
      type: "text",
      options: [],
      width: 260,
      readOnlyReason: "字段只读：无写权限",
    },
  ],
};
