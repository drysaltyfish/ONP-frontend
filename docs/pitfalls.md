# 踩坑记录

按约定（`docs/agents/frontend-conventions.md` 第 12 条），这里只记「实现过程中真实踩到、不写下来下次一定再踩」的东西；源码注释只留结论与指针。

## 工具链

1. **TypeScript 7 移除了 `baseUrl`**：`tsconfig` 里再写 `baseUrl` 会直接报 `TS5102`。`paths` 现在相对 tsconfig 所在目录解析，别名只需 `"@/*": ["./src/*"]`。
2. **`pnpm exec` 在 Windows 上不能用 `execFileSync("pnpm.cmd", …)`**：Node 会抛 `spawnSync pnpm.cmd EINVAL`。契约脚本因此直接用 `process.execPath` 跑 `node_modules/openapi-typescript/bin/cli.js`，不经过包管理器。
3. **React Compiler 的 lint 规则会把 `useVirtualizer()` 判为 incompatible-library**：该库返回的函数无法安全 memoize。网格组件本就每帧重渲染，定点豁免并写明理由；不要把这条规则全局关掉。
4. **`performance.now()` 不能出现在渲染期**：`react(purity)` 会报错；首帧耗时改为在 effect 里取起点、在 rAF 回调里结算。

## 网格

5. **TanStack Virtual 在 jsdom 里量不到布局**：`getVirtualItems()` 返回空数组（滚动容器高度为 0），组件因此保留一个「按视口高度估首屏区间」的退化分支——浏览器里永远走虚拟器分支，测试里靠它拿到稳定行数。
6. **TanStack Table v9 需要显式注册 features**：v9 与 v8 的 API 不同（`tableFeatures()`、按需注册），PoC 只需要列映射，因此没有接入表格模型。收口时确认全仓零引用，依赖已移除：排序、筛选、分组都在服务端，再引入一套表状态会与视图配置形成两份真相（`docs/adr/0011`，取代 `docs/adr/0006` 里「TanStack Table 管表格模型」的表述）。
7. **jsdom 没有布局，`autoFocus` 也不该用**：编辑态改用 ref + effect 聚焦，既避开 `jsx-a11y/no-autofocus`，也让「进入编辑」这个用户动作决定焦点。
8. **pnpm 12 的 agent skills 要在配置里拒绝**：依赖可以在 `skills/` 下带 `SKILL.md`，install 后会提示 `pnpm approve`；不处理不等于安全，等于把「是否链接」留给了下一次交互。在 `pnpm-workspace.yaml` 的 `permissions.<pkg>.skills: false` 显式拒绝，理由写进 AGENTS.md，由 `pnpm skills:check` 核对。这一条曾是「只写在文档里」的反例：`@tanstack/react-table` 移除时 `permissions` 块被一起删掉，AGENTS.md 的指针空着，而没有任何一步会红——门禁要防的就是这种「配置比文档先没」。
9. **测试里不要写「条件断言」**：`oxlint` 的 `vitest/no-conditional-expect` 会拦下 `try { … expect(…) } catch` 与 `if (…) expect(…)` 这类写法，`vitest/expect-expect` 又会认为「只在辅助函数里断言」的用例没有断言。做法是辅助函数只**捕获并返回**错误，断言写在用例里；事件断言用 `toMatchObject` 一次说清形状。

## 组件底座

10. **重新生成会覆盖手改**：`shadcn init` 直接替换了同名的 `components/ui/button.tsx`；`add` 对已存在的件默认打印 `Skipped 1 file`，带 `--overwrite` 时才覆盖。原因：CLI 以 registry 原文为目标内容，它比的是 registry 与磁盘，不是与你的改动。结论：`components/ui/**` 不手改，行为差异外包一层或重新生成后 `--diff` 比对（`docs/adr/0009`；探针 §3.2、§4.1）。
11. **变量块不能回到 `styles/index.css`**：生成工具把 `:root` / `.dark` 变量写进 `src/styles/index.css`（仓库外探针里是 106–233 行），构建后 `--primary` 由蓝变灰、`--surface` 一类保留原值，整套主色丢失成混搭调色板；同一份文件还会让视觉 token 门禁报 62 处 `raw-color`。原因：同名变量同特异性、后写胜出，顺序由文件决定。结论：变量块只出现在 `tokens.css`，`index.css` 只留 `@import` 与基础层（`docs/adr/0009`、探针 §5.3/§8.1、`scripts/check-design-tokens.mjs`）。
12. **CLI 非交互必须显式给预设与覆盖参数**：`init -t vite -b radix -y` 只打出 preset 菜单就退出，**EXIT=0 但一个文件都没生成**；`add` 遇到同名件不覆盖，只提示 `Skipped 1 file`。原因：`-y` 只跳过最终确认，preset 仍是必选项，stdin EOF 被当成「没选」；覆盖要 `-o` / `--overwrite`。结论：脚本化一律带 `-p <preset>`（或 `-d`）与 `-b radix`，覆盖生成物显式给 `-o`；退出码 0 不等于做了什么，用 `git status` 核对（探针 §3.1、§4.1）。
13. **生成物与仓库的格式规则天然不一致**：22 个生成 `.tsx` 全部过不了 `.oxfmtrc` 的 `--check`，`input-group.tsx` 另有 4 条 jsx-a11y 错误；只想用 `input` 也会被传递依赖带进 `input-group`。原因：上游按自己的格式与结构分发，不随下游仓库规则走。结论：不逐行例外，三条门禁按 `**/components/ui/**` 整目录忽略；`components/` 其余部分与 `features/**` 不豁免（`docs/adr/0009` 的门禁表；探针 §6.3/§6.4）。
14. **生成件 dialog 的默认关闭按钮把无障碍名称写死成英文 `Close`**：`showCloseButton`（默认开）渲染的是 `<span class="sr-only">Close</span>`，中文界面里读屏会念英文，而 `components/ui/**` 不手改。结论：仓库统一从 `components/common/AppDialogContent.tsx` 进弹层，它关掉生成件的按钮并换成中文「关闭」；`tests/components/dialog-close.test.tsx` 钉住名称（票 ui-foundation-14 第 6 条）。

## 协同

15. **浏览器读不到 WebSocket 握手失败的原因**：握手被 403 拒绝时只有 `error` + `close(code=1006)`，没有 HTTP 状态或错误码，和断网、代理错误长得一样。结论：适配层在连续两次握手失败后主动走一次 REST 令牌刷新，刷新失败只标记离线并继续退避；会话是否结束仍由 REST 的 401 判定（票 m2-frontend-18）。
16. **`Y.encodeStateAsUpdate(doc, 空状态向量)` 会抛 `Unexpected end of array`**：空字节不是「空状态向量」，Yjs 会当损坏的编码解码。取全量要调用不带第二个参数的 `encodeStateAsUpdate(doc)`；`CellTextDoc.updateSince("")` 已按这条实现（票 m2-frontend-22）。
17. **`text_snapshot` 是替换，`text_update` 是合并**：把快照当增量应用会叠出一份重复文本；服务端只在补齐全量时发快照（票 m2-frontend-22）。
18. **高频协同帧不要逐帧 setState**：`presence` / `cursor` 每秒最多十条，逐帧 setState 会让记录页跟着重渲染。做法是 `useSyncExternalStore` + 外部 store（连接、presence），页面对快照做稳定比较（票 m2-frontend-18/21）。
19. **服务端 presence 聚合包含自己，光标只发给其它订阅者**：成员列表出现自己是正常的；不要用「过滤自己」当作光标去重的实现，自己光标的缺席来自服务端投递范围（票 m2-frontend-21）。

## 代理工具

20. **Windows 上 `apply_patch` 偶发 `ReplaceFileW EIO (1175)`**：同一路径刚被读写时替换失败，重试一次即成功。不要把它当代码错误，也不要退回 `write` 覆盖（会绕过补丁的整包校验）；间隔后重试或把大补丁拆小。工具层若支持，应对 `EIO` 自动重试一次。
21. **回合开始时的 Timeline 计划可能是调用前的快照**：工具返回的 `progress` 才是当前值；不要因为系统快照显示 pending 就重复写一遍已完成的任务，先 `timeline_read` 或看最近一次 `timeline_tasks` 的回执。
