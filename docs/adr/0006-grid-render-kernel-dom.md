# 表格渲染内核：DOM 虚拟化，自研单元格交互

表格视图用原生 DOM 渲染：TanStack Table 管表格模型（列、排序、分组、选择），TanStack Virtual 管行/列虚拟滚动，
单元格渲染器与编辑器自研。不引入电子表格或数据网格库（Univer / Glide / AG Grid / Handsontable / VTable 均评估后放弃），
也不走 canvas 自绘。

理由不是「DOM 更简单」，而是 canvas 路线省不掉的成本：**输入栈**（IME 组合期、选区与光标、剪贴板矩阵、拖拽与指针命中）
与**可访问性栈**（ARIA 语义、焦点顺序、键盘导航、读屏播报）都要在 canvas 上从零重建，并与浏览器原生行为对齐；
而绘制本身只占其中一小部分。DOM 让这两套栈免费可用，也让打印、组件测试与亚像素布局回到常规工具链。

成本要如实算：DOM 路线约 40–60 人周；其中「在 TanStack Virtual 之上补一层 ARIA 语义」不是零成本，
另留 2–4 人周余量（`role=grid/row/gridcell`、`aria-rowcount/colcount`、焦点锚点、可视区播报）。

## 翻案条件

以真实的瓶颈切换点为准，不看列数或「是否富文本」：

1. **同帧需布局的单元格数**（可见区 + 预渲染区）持续超过约 2,000 个，且实测掉帧；
2. **非编辑态出现复杂布局**（多行自适应、嵌套布局、内嵌图片/图表），使 DOM 布局成本超过绘制成本。

任一条被实测证实，再评估 canvas 内核；届时数据层与单元格组件应可复用，只换渲染层。

## Considered Options

- Canvas 自绘：绘制可控、滚动更稳，代价是输入栈与无障碍栈重建，估算 50–70 人周。
- Glide Data Grid：MIT、原生 React、canvas、Teable 生产在用；但 2024-02 后停更，需要 fork 维护。
- Univer OSS：只有 Sheets/Docs，缺关系表模型；打印、协同在商业版；与「记录 + 字段 + 视图」的数据模型不对齐。

## Consequences

打印与窄屏可以走原生 CSS（打印口径见后续决策）；组件测试可用 Testing Library；
但虚拟滚动与 ARIA 的组合需要专门设计行/列计数与焦点锚点，这部分工作量已计入上面的余量。

## 后续：表格模型层不接 TanStack Table（2026-12）

排序、分组与筛选确定在服务端执行，列交互由自研内核承担，因此不引入 TanStack Table 的表格模型层；
本文的渲染内核结论（DOM 虚拟化、自研单元格交互、翻案条件）不受影响，取舍见 [ADR-0011](0011-milestone-phasing-and-view-model.md)。
