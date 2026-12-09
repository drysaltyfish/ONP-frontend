# ONP 前端

本仓库是维枢表格的前端（React + TypeScript；自研 DOM 虚拟网格；Yjs 仅用于长文本单元格）。领域术语以 `ONP-backend` 的
[GLOSSARY.md](https://github.com/drysaltyfish/ONP-backend/blob/main/GLOSSARY.md) 为权威；本文件只记录
前端侧新增或收紧用法的术语。应用、数据表、字段、记录、单元格、视图、评论、通知、表单、共享令牌、在线状态、
表序号、协同操作等共享术语不在此重复定义。

## Language

**维枢表格（Weishu Table）**：
本产品对外呈现的多维表形态。前端口径一律说「维枢表格」或「表格」，不说「多维表格」。
_Avoid_: 多维表格、Base、Bitable

**只读格（Read-only Cell）**：
因字段只读、字段可读不可写、行写谓词或视图裁剪而不可编辑的单元格；能预判就置灰，不能预判则以服务端拒绝为准。
_Avoid_: 禁用格、不可编辑单元格

**编辑会话（Editing Session）**：
从一个单元格获得编辑焦点到提交（或被拒、被回滚）的完整过程；一次会话可能产生多个协同操作。
_Avoid_: 编辑态、焦点态

**权限降级（Permission Degradation）**：
服务端拒绝写或权限被撤销后，界面从可编辑切到只读并说明原因的行为。
_Avoid_: 报错、失败提示

**协同桥（Collab Bridge）**：
把表格编辑产生的变更映射为协同操作、并把服务端确认结果写回本地状态的适配层；它不是第二份数据源。
_Avoid_: 同步层、CRDT 层

**在线光标（Cursor）**：
协同通道里广播的他人光标位置；服务端聚合、节流、不落库。
_Avoid_: 指示器、marker、选中区域

**视图配置（View Config）**：
视图的筛选、排序、分组、字段显隐等定义；它有独立的版本空间，与记录变更不在同一套序号里。
_Avoid_: 视图设置、布局

**契约锁（Contract Lock）**：
记录前端类型生成所依据的后端 OpenAPI 身份的锁文件：源仓库、commit、spec 哈希、生成器版本与产物哈希。
_Avoid_: 版本锁、依赖锁
