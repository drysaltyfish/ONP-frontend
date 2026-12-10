# 踩坑记录

按约定（`docs/agents/frontend-conventions.md` 第 12 条），这里只记「实现过程中真实踩到、不写下来下次一定再踩」的东西；源码注释只留结论与指针。

## 工具链

1. **TypeScript 7 移除了 `baseUrl`**：`tsconfig` 里再写 `baseUrl` 会直接报 `TS5102`。`paths` 现在相对 tsconfig 所在目录解析，别名只需 `"@/*": ["./src/*"]`。
2. **`pnpm exec` 在 Windows 上不能用 `execFileSync("pnpm.cmd", …)`**：Node 会抛 `spawnSync pnpm.cmd EINVAL`。契约脚本因此直接用 `process.execPath` 跑 `node_modules/openapi-typescript/bin/cli.js`，不经过包管理器。
3. **React Compiler 的 lint 规则会把 `useVirtualizer()` 判为 incompatible-library**：该库返回的函数无法安全 memoize。网格组件本就每帧重渲染，定点豁免并写明理由；不要把这条规则全局关掉。
4. **`performance.now()` 不能出现在渲染期**：`react(purity)` 会报错；首帧耗时改为在 effect 里取起点、在 rAF 回调里结算。

## 网格

5. **TanStack Virtual 在 jsdom 里量不到布局**：`getVirtualItems()` 返回空数组（滚动容器高度为 0），组件因此保留一个「按视口高度估首屏区间」的退化分支——浏览器里永远走虚拟器分支，测试里靠它拿到稳定行数。
6. **TanStack Table v9 需要显式注册 features**：v9 与 v8 的 API 不同（`tableFeatures()`、按需注册），PoC 只需要列映射，因此暂未接入表格模型；第一个需要排序/分组/选择的票再引入，并在 ADR-0006 的约束下复用。
7. **jsdom 没有布局，`autoFocus` 也不该用**：编辑态改用 ref + effect 聚焦，既避开 `jsx-a11y/no-autofocus`，也让「进入编辑」这个用户动作决定焦点。
8. **pnpm 12 的 agent skills 要在配置里拒绝**：依赖可以在 `skills/` 下带 `SKILL.md`，install 后会提示 `pnpm approve`；不处理不等于安全，等于把「是否链接」留给了下一次交互。在 `pnpm-workspace.yaml` 的 `permissions.<pkg>.skills: false` 显式拒绝，理由写进 AGENTS.md。
9. **测试里不要写「条件断言」**：`oxlint` 的 `vitest/no-conditional-expect` 会拦下 `try { … expect(…) } catch` 与 `if (…) expect(…)` 这类写法，`vitest/expect-expect` 又会认为「只在辅助函数里断言」的用例没有断言。做法是辅助函数只**捕获并返回**错误，断言写在用例里；事件断言用 `toMatchObject` 一次说清形状。
