# CHANGELOG

## 2.6.5 — 2026-12-15

**适配 DSH 0.3.0-rc.2：放宽宿主版本区间，0.3 正式版不再被旧上界挡住。**

- `engines.dsh` 与 `peerDependencies["@deepseek-ai/dsh"]`：`>=0.2.2-0 <0.3.0` → `>=0.2.2-0 <0.4.0-0`。
  宿主的版本判定是 `semver.satisfies(runtime, range, { includePrerelease: true })`：旧区间把预发布 `0.3.0-rc.2` 当作 `<0.3.0` 放行（所以现在能加载），但 `0.3.0` / `0.3.1` 正式版不满足，升级后会被判 `incompatible-version` 整行停用。新上界 `<0.4.0-0` 放行 0.3 正式版与 0.3 补丁版，同时排除 0.4 预发布。
- `peerDependencies["@deepseek-ai/dsh-client-ui-sidebar-right"]`：`^0.2.1-rc.1` → `^0.2.1-rc.1 || ^0.3.0-rc.2`（caret 在 0.x 锁次版本，旧区间不含 0.3 线；optional peer 当前不挡加载，但 npm/peer 体检会报）。
- `peerDependencies.react`：`>=18.2.0` → `^19.3.1`。DSH 0.3 的 Web/Desktop 客户端只提供 React 19.3；插件客户端只用 `createElement` 与 hooks，无 `findDOMNode` / `ReactDOM` / `defaultProps` 等已移除 API。
- 实测复核（2.6.4，2026-12-15）：在 `0.3.0-rc.2` 上 `dsh-chronicle` bundle enabled 无 error、Config schema 已识别；`chronicle_ping` 六服务全 ✓、10 条面板路由已注册；`chronicle_facts` / `chronicle_today` 可执行；客户端两个面板 slot key 均 `active`，10 个主题 token 均在；`2026-12-14` 于 00:36:20 由 `boot` 收口产出 `2026-W51.md`（含 LLM 日结）并本地提交。
- 面板 API 口径更新：DSH 0.2.2-rc.2 起 `webServer.register` 默认 `auth: 'required'`，未带登录凭据直接请求 `/chronicle/api/*` 返回 401（实测）；Web 同源登录态与 Desktop 的 `dsh-app://app` 转发会带上宿主会话凭据，面板照常可用。插件自己的回环守卫保留作纵深防御，**不要**给路由加 `auth: 'anonymous'`。
- 文档：README / README.en 的跨宿主说明更新为 `0.3.0-rc.2` 复核记录，补宿主鉴权口径；英文版状态行从落后的 `v2.5.2` 对齐到 `v2.6.5`。
- 验收：`node --check index.js client.js` 通过、`package.json` 解析通过、`npm test` **262/262** 通过；semver 复核新区间接受 `0.3.0-rc.2` / `0.3.0` / `0.3.1` 且拒绝 `0.4.0-rc.1`。

## 2.6.4 — 2026-12-04

**日卡条数与摘要对齐（实机 `30 items` vs 摘要 `86 items`）。**

- 分页切片原来把日卡的 `count` 截成「本页条数」，于是同一天摘要写 86、日卡写 30
- 现在保留真实总数，分页时显示「已显示 30/86 条」（en: `showing 30/86`），英文 README 同步 CLI 章节与测试数
- 新增用例：86 条的一天首屏只铺 30 条时，必须同时报出总数

## 2.6.3 — 2026-12-04

**修「近 7 天摘要」只覆盖 3 天。**

- 摘要原来复用 `recent` 的 `dayList`，而 `recent` 有 `limit=200` 上限：忙的一周里 200 条只够铺 3 天，标题却写「近 7 天」（2026-12-04 实机：`Last 3 days · 200 records`）
- `summary` 现在带全量按天聚合的 `digest`（真实条数 + 每天 top 5 + 日结），面板优先用它；老宿主/测试桩没有 `digest` 时退回 `dayList`
- 新增两条用例：API 的 digest 聚合（12 条真实条数、top 5、7 天窗口）、面板优先用 digest 且不被 200 条上限截断

## 2.6.2 — 2026-12-04

**再修一次发版门禁：语言钉死要覆盖 `document`。**

- p9 顶部把 `navigator.language` 钉成 `zh-CN`，并在 `navigator` 不可重定义时退回 `document.documentElement.lang`（`resolveLocale` 先看它）
- v2.6.1 只改了 `renderSeeded`，而失败的四个用例是直接 `__seedSlot` 的，没走那个 helper

## 2.6.1 — 2026-12-04

**修发版门禁：面板用例的语言依赖。**

- p9 的 `renderSeeded` 现在把语言钉死为中文（未显式给 `uiLocale` 的用例），英文用例自己传 `en`
- 原因：CI 的 ubuntu `navigator.language` 是 `en-US`，本机 Windows 是 `zh-CN`；同一批「应为中文」的断言在 CI 全红、本地全绿（v2.6.0 的 tag 因此没能发出去）
- 顺手：六个视图标签改用本帧 `resolvedLocale` 取文案，不再读模块级全局（实机出现过「标签英文、正文中文」）

## 2.6.0 — 2026-12-04

对应 `docs/REVIEW-2026-12-04.md`。

### 安全

- 面板守卫 `isLoopbackHost` / `isLoopbackAddress` 改为精确判定（127.x 四段 + localhost + `[::1]`），修掉 `Host: 127.0.0.1.evil.com` 放行的 DNS rebinding 读取；新增 `Origin` 回环校验。本机实测原来该 Host 返回 200 + 全部事实。
- `/recent` 只回文件基名，不再回传绝对路径。
- 脱敏补 6 类形态：`aws_secret_access_key`、腾讯 `AKID…`、`GOCSPX-…`、SendGrid `SG.…`、PGP/EC/DSA 私钥块、Discord token。
- `git add -A` 改为白名单路径（chronicle / facts / entities / arcs / capsules / graph / MEMORY.md / AGENTS.generated.md / index.md），不再把用户放进 vault 的文件一并提交。

### 数据正确性

- `closeDay` 串行化（`serializeClose`）+ 事实索引读改写串行化（`serializeFacts`）：tick 与手动收口并发不再丢事实。
- `keepDays` 清理挪到启动收口**之后**（原来先删后收，长假后开机永久缺失且不报）。
- `closedDays` 与 `closedStamps` 同宽（90 天）；有戳的天不再因列表截断被判「未收口」而每 tick 重收。
- LLM 超时改用 `withTimeoutAndAbort`：超时 `abort()` 并透传 `signal`，不再留下继续烧 token 的调用。
- 打分缓存键改为**事件集指纹**（原来规则 ref 集比 LLM ref 集，永不命中 ⇒ 每天重算整周）。
- 送模型的轮数封顶 200（按规则分取高分轮），超限在结果里留话。
- 规则档条目补 `project = ws`：周文件 `#项目` 标签、注入 `focusProject`、按项目导出三样恢复。
- 工具名型标题不进事实层；疑问句标题的「决策」降为 `question`；事实新增 `workspaces`。
- 注入记账改记 `exposures`，`hits` 只由检索累加（原来 1,744 次 hits 全是注入自计数）。
- 注入行加 TTL（`injectTtlDays`，默认 30 天）；复现过的按最后一次复现续期。

### 工具与面板

- `chronicle_capsule` 改追加写（并发调用不再只留后一条）。
- `chronicle_export_rules` 声明 `project` 参数（原来 execute 读它但 schema 不可达）。
- `config.panel=false` 真正不注册路由。
- 启动清扫 24 小时前的 `*.tmp-*` 残留。
- `chronicle_doctor` / `chronicle_ping` 的 output schema 与实际返回对齐；doctor 补 `pendingDropped`、lookback 与 tick 一致（30 天）。
- 面板：错误态保留时间轴；重试按钮颜色 token 修正；图谱显示「全图 N 个实体，仅显示前 M」；`facts` 端点补 `q`/`scope`。
- README：`injectBudget` 默认 140、配置 20 项、测试数改为「`npm test`」；`package.json` disclosure 同步。
- 测试：250 条全绿（原 223 全绿是错误陈述——当时 222 过 1 红；本轮新增 25 条）。

### 取证与身份（第二批）

- 新增工具 `chronicle_why`（11 个工具）：给一个决定或某一天，返回结论/为什么/判别信号 + 证据轮次 + 该轮之后同一会话里的工具调用；证据回不到源会显式报出。
- 事实 id 加工作区后缀（`kind-slug@workspace`），一次性迁移只处理「恰好一个已知工作区」的旧事实，多工作区不猜；撞车时证据并集合并、旧页归档。

### 面板（第二批）

- i18n：文案表 23 → 88 键（zh/en 键集一致），缺键回落「当前语言 → 英文 → key 名」；用户可见中文残留 0。
- a11y：可点击行/事实行/线索行改 `role=button` + `tabIndex` + Enter/Space；tab 组 `role=tablist/tab` + `aria-selected`；内容区 `aria-live`；图谱支持 Esc 复位 / `+` `-` 缩放 / 方向键平移；`T.faint` 对比度提到 ≥4.5:1。
- 性能：近期视图 30 条一页 + 「加载更多」（本地切片，零往返）。
- 测试 harness 修一处假绿：`useRef` 每次返回新对象，`seq` 竞态守卫永远读到 0；补 8 条异步/交互用例（竞态、超时、500 保留内容、分页零往返、键盘操作、对比度）。

### 文档

- 新增 `README.en.md`（与中文版逐节对齐，含 11 个工具），`package.json files` 收录；README 顶部加语言互链。

### 产物可读性（第三批）

- 周文件：标题「改 X」的条目按天、按文件聚合为一行「文件改动（N）」，**证据 ref 全量保留**；未被任何分区收走的条目改成列表项，不再渲染成与分区同级的 `### ★N`。实测规则档周（W49）体积 −18.6%，LLM 档周（W48，只有 36 条「改 X」）−3.0%。
- `MEMORY.md`：新增晋升门槛（有判别信号 / 重评条件 / 复现过，或属约定·坑·被否·疑问），其余折叠进文末 `<details>流水`；本机 689 条 → 晋升 166 条，主索引段 96.6 KB → 33.8 KB。流水仍写页、仍在 index.json、仍可检索。
- 仓库根 `.gitignore` 覆盖运行时产物目录（chronicle/ facts/ entities/ arcs/ capsules/ index/ graph/）。
- 标题生成：简短输入（「继续」「已经重启」）时优先「工作区 · 动作」，其次才是「改 文件名」——标题说明在做什么，而不是动了哪个文件（§5.2-C）。
- 导出追溯（§6.3）：每条规则带第一个证据 `ref`，证据悬空的显式标「证据未核验，谨慎采用」；事实页 frontmatter 声明 `scope`，导出/检索按声明过滤。
- 面板文案真源与派生物打通：`locale/zh.json`/`en.json` 由 `scripts/gen-locale.mjs` 从 client 内联表生成（89 键），`--check` 做漂移门并接入 CI；宿主端点下发同一份内容，client 启动时覆盖。
- 面板文案外提闭环：宿主 summary 宣告 `localeEndpoint`，面板启动时取一次 `/chronicle/api/locale` 覆盖内联表（取不到继续用内联表，老宿主与测试桩不受影响）；缺键仍走「当前语言 → 英文 → key 名」回落。
- 新增独立 CLI（§6.4 第一步）与 **Claude Code 适配器**：`import claude-code <会话.jsonl>` 把 Claude Code 的会话行转成同一事件格式（思考块丢弃、成功 toolresult 只留 ok、失败留正文、子代理默认跳过），重复导入按 sid#seq 去重；用本机真实会话（80 行 / 1 会话）实测解析通过。：`bin/chronicle.mjs` + `package.json bin`，`dsh-chronicle close <day> --data --vault` 不依赖 DSH 宿主即可收口；宿主只承担采集，事件写成同一格式的其他 harness 可直接复用。
- 时间胶囊：明确**永不自动删除**（`keepDays` 只清 events；胶囊是留给未来的话，按天删是反的）。
- 事实取代链补 end-dating（§6.3）：旧事实记 `supersededOn`（被取代日期），新事实记反向 `supersedes`，事实页两处都渲染；导出仍按 `superseded` 跳过。
- 默认档改为 `scoring: llm`（§5.2-B，用户 2026-12-04 拍板「可以花调用」）：每天一次调用把规则筛出的候选（★≥3，候选不足 10 轮才回退全量）整理成一天，日结、判别信号、重评条件随之产出；失败自动退回 rule。规则档保留为降级。

## 2.5.2 — 2026-11-14

**一次性迁移：给「已收口但没记 `closedStamps`」的历史天补上收口基线。**

### 为什么

v2.4.2 之前，手动 `chronicle_close` 只写 `closedDays`、不写 `closedStamps`。后果有两个，都是静默的：

- `settledDays` 对这几天永远判不出「收口后事件又变了」⇒ 那些天之后补进的事件**永不再进产物**（11-12 曾因此丢 60.6%）；
- `chronicle_doctor` 常年警告「已收口但没记事件时间戳 N 天」，而用户无法通过插件自身修掉它——**直接改 `state.json` 会被进程内存里的 state 覆盖**（2026-11-13 实测：手工补的三个戳被当晚自动收口的整体回写冲掉）。

### 修

`lib/time.js` 新增 `migrateStamps(state, {dayStamps, version})`（纯函数）：启动时对 `closedDays` 里没有戳的天，把**当前事件文件 mtime** 记为收口基线。

- 语义是「以此刻的内容为已收口状态」，之后若有追加（回捞补旧会话），戳与 mtime 拉开，重收判据照样生效——**不是冻结**；
- 没有事件文件的天（被 `keepDays` 清掉或从未落盘）跳过，不造假戳；
- 已有戳不覆盖；靠 `state.stampsMigration` 旗标只跑一次，重复调用返回 `alreadyDone`。

本机预演（真实 state，只读）：会补 `2026-11-09 / 10 / 11` 三天，无跳过。

### 测试

221 → **223 条全绿**（补全/跳过/不覆盖/幂等 + 「补过戳的天事件再变仍会重收」）。

---

## 2.5.1 — 2026-11-13

**面板补审（client.js 1,462 行）后的修复批次。** 补审找到 2 个 P0、4 个 P1；这版修掉 P0 全部 + P1 多数。

### P0-1 错误态无重试 + fetch 无超时

- `call()` 加 `AbortController` + 8s 超时（原来请求悬挂会让面板**永久**停在「读取中…」）。
- 错误块加重试按钮；**点当前标签也能重取**（原来同一个 key 不触发重渲染，一次 500 之后只能切走再切回）。

### P0-2 检索结果被时间轴重排

`search`/`related` 原来复用 `renderTimeline`，先按天 desc、再按板块序，把 `searchEntries` 算好的相关性顺序**整个打散**。
现在走独立扁平列表 `SearchRow`：保留返回顺序、显示相关性分数。

### P1

- **locale 纯性**：`currentLocale` 不再每次渲染都写，收敛到 `useMemo`（完全纯净要把 locale 逐层传参，留作后续）。
- **订阅 cleanup 形状兜底**：宿主 `locale.subscribe` 的返回值三种形状（函数 / `{dispose}` / 无）都接住，避免卸载时 `destroy is not a function`。
- **图谱帧率**：setState 从每 2 帧降到每 4 帧；`count < 140 || alpha > 0.05` 这个「或」让 140 帧永远不成立（alpha 收敛约需 198 步）——改成「两个条件都满足」，并在 alpha 收敛后立刻停。
- **近期列表截断**：`recent` 的 limit 从 50 提到 200（忙碌的一周 50 条只覆盖最近 1–2 天，其余天会从时间轴里整块消失）。

### 首屏补偿（C2 冻结纪传体后）

「近期」顶部新增 **近 7 天摘要 + 一键复制**：只用 recent 已返回的 `dayList`，0 新 API、0 新路由、0 新视图；回滚只需删一个节点。

### 其他

- 空 query 不再显示「没命中」，改成「输入关键词后回车」。
- 删掉从不读取的 `state.view` / `view2` 死代码。
- 面板测试 12 → **14 条**（新增「检索保序并显示分数」「周摘要存在」）。

**未修（P2，需真实浏览器验证或收益低）**：每次切视图重取 summary、滚轮缩放与面板滚动冲突（React 17+ 被动监听）、pointer capture 失败后节点钉死、图例/空态硬编码中文、`Row` key 缺 `ref` 时的碰撞。

---

## 2.5.0 — 2026-11-13

**定位变更：从「记忆系统」改为「可审的决策台账 + 编年史」。** 依据是 `docs/FEEDBACK-2026-11-13.md`（三方视角合并：工程审计 / 重度使用者行为数据 / 趋势研究）。

### 为什么换定位

真实使用数据（5 天）说的不是「它在记忆」，而是「它在记账」：

- 正常使用日（11-12）它全天只被调用 **1 次**（收口）、查询 **0 次**；70 次调用里 69 次发生在开发/审计它的日子。
- 事实 92 条：`hits>0` 10 条（10.9%），而真实「被读过」是 **3 次检索**；`repeated` 1 条、`supersededBy` **0 条**、`question` 8 条全开着。
- 事件 13,649 条里 87.2% 是工具噪声；**130 个去重引用全部是 user 事件，toolresult 引用 0 次**。
- 实体页 28 个里 20 个是源码文件名（71%）。

按「记忆系统」考核，这些是失败；按「三个月后能查出那天为什么那么定」考核，它在做且做得比对手细。**所以换考核口径，不是加功能。**

### D1 · 导出对齐 AGENTS.md，并报 diff

- `renderRulesMarkdown` 正文去掉时间戳（否则每次导出都制造 diff），改用 `<!-- dsh-chronicle:begin/end -->` 包裹，可幂等替换进 `AGENTS.md`。
- 新增 `diffExport()`：只比内容行，忽略注释/标题/空行。
- `chronicle_export_rules` 无论是否落盘都更新基线（`dataDir/exports/rules-last.md`），返回 `addedCount / removedCount / first`，工具输出直接显示「相对上次 +N / −M」。
- 路径：`lib/rules.js`、`index.js`。

### D3 · 注入行重写（唯一每轮进上下文的机制）

旧实现实测输出不可读：`[chronicle] 空态文案统一口径：……「这段时…；部署与依赖双约束（……）`（80 字硬切成两段断句，第二段无可执行信息）。

- **一条一行**，不再拼接；优先级：带 `detector` 的坑 > 带 `expiresWhen` 的决策 > 约定。
- 按标点断句（`fitLine`），预算默认 **140**（原 80）。
- **注入也记 `hits`**：`onPick` 回调把「这次注入了哪条」交回宿主，按 tick 窗口去重后随 `bumpFactHits` 落盘——「注入有没有用」从此可测。

### D2 · 工具噪声换可回答的动作账本

- **成功的工具结果不再写行**（实测 5,993 条、43.6% 行数 / 27% 字节零消费）。
- 失败结果连正文一起留（截断 400 字，走同一套脱敏），`chronicle_doctor` 新增「工具失败 N 次 + 前 3 条原因」，把「那天为什么失败」变成一句话能答的问题。

### C1 · 检索简化

砍掉**实体图 2 跳扩散**与**时间半衰期**（`searchEntries`），保留 IDF 词面 + 实体名精确 + 重要度 + 单字回退。守门指标：30 天内 `search ≥ 20` 次或出现「找回 30 天前结论」的成功案例，再考虑加回（`expandHops` helper 保留未删）。

### C2 · 纪传体冻结

`entityRule` 默认 `off`：不再生成实体页（28 个里 20 个是源码文件名），**图谱仍照写**、面板可视化不受影响。想恢复设 `on-hit` / `score` / `always`。

### C3 · 配置面收敛

`followModel` / `scoringModel` 删除：打分**永远跟随宿主当前选中模型**（要换就在宿主里换）。21 项配置 → 19 项。多档组合会让「同一天两次收口结果不同」，直接损伤「可审」这个卖点。

### 测试

210 → **218 条全绿**（新增 D1/D2 8 条；改写 2 跳检索断言、注入预算与 Config 默认值断言）。

### 兼容性

- 事件文件：历史 `toolresult` 行保留不动（不可变），新行只在失败时产生；`chronicle_doctor` 的 kind 分布会随时间自然变化。
- 配置：删掉的两个键若在 profile 里残留会被忽略，不影响加载。

---

## 2.4.2 — 2026-11-13

**重收 11-12 后 `evidenceStale` 从 21 涨到 26 —— 判据用错了宇宙。**

### 现场

v2.4.1 上重收 11-12（LLM 档）成功，但复查发现 `evidenceStale` 21 → **26**，
而这 26 条的 27 个 evidence ref **全部能在 `events/` 里找到**（0 缺失）。

### 根因

`lib/close.js` 的 `liveRefs` 取的是**当期周文件的条目 ref**：

```js
const liveRefs = new Set()
for (const d of days) for (const e of d.entries) if (e.ref) liveRefs.add(e.ref)
```

条目是**打过分的摘要**：模型漏归组、低分折叠进附录、`mergeProjects` 合并，
都会让「仍然可回源的证据」不在 liveRefs 里 ⇒ 被标成悬空。
重收时 LLM 只产出 32 条（规则档 60 条），条目变少 ⇒ 假标记变多。

**「证据还在不在」的宇宙是事件流，不是当期摘要。**

### 修

新增 `collectAliveRefs(dataDir, days)`：条目 ref ∪ 最近 30 天 `events/*.jsonl` 的 `sid#seq`
（每天约 4.6 ms/MB，读不出来的天跳过——宁可漏判悬空也不误标）。
`markStaleEvidence` 改用它。补回归：条目里只有 `s1#1`、事件库里有 `s1#1/s1#2` ⇒ `s1#2` 必须算活着。

### 数据修复（本机现网，92 条事实）

用新判据重算：**26 → 0**（27 个 ref 全部命中）。已回写 `facts/index.json` 与 26 个事实页，
vault 单独提交 `chronicle: 修正 26 条事实的 evidenceStale 假标记（判定改为按事件流）`。
另把 09/10/11 三天的 `closedStamps` 回填成当前 mtime（依据：这三天的打分缓存 mtime 都是
11-12 15:59–16:01，即它们是在当天结束之后才重算的，不存在 11-12 那种「收口时还没写完」的缺口；
回填语义是「以此刻的状态为已收口基线」，之后若有追加仍会触发重收）。

---

## 2.4.1 — 2026-11-13

**重启后按报告 §5 验证时发现的新问题：收口「历史某一天」会把还没过完的今天写进周文件。**

### 现场

在真实数据的**副本**上重收 2026-11-12，返回 `daysIncluded: 5`，周镜像 `days` 里多出 `2026-11-13`，
最大 ts 是当天的 `19:38` —— 也就是此刻还没结束的一天被合进了历史产物。

### 根因

`lib/close.js daysOfWeek()` 只判「同一周、有事件」，没有「不晚于收口目标天」的约束：

```js
for (const day of all) {
  const ms = new Date(`${day}T12:00:00`).getTime()
  if (weekId(ms) === week) wanted.push(day)   // ← 今天也会进
}
```

方案 B 的第一条就是「永远不收今天」，而被收口的是 11-12 时 `today` 参数是 11-12，
循环却把 11-13 也收了 —— 自动 tick 收昨天、以及任何手动收口历史天，都会带上当时的半截今天。

### 修

`daysOfWeek()` 加 `if (day > today) continue`；补一条回归（同日一周 5 天、目标 11-12 ⇒ 只返回 4 天）。
副本重跑确认：`daysIncluded: 4`、`days` 不含 11-13、11-12 仍正确补进 39 条 15:51 之后的记录。

---

## 2.4.0 — 2026-11-13

**按 2026-11-13 全量审计（`docs/AUDIT-2026-11-13.md`）修订 22 项。两条 P0 都是「收口台账只写了一半」。**

### 现场（两条 P0）

`state.json` 里有 `closedDays: [09,10,11,12]`，**没有 `closedStamps`、也没有 `lastClose`** ——
也就是说自动收口路径一次都没跑过（4 天全靠手动 `chronicle_close`），而两条路径各写一半台账：

- 定时器路径（`index.js:396-407`）只写 `lastClosedDay/lastClose/closedStamps`，**不写 `closedDays`**
  ⇒ `settledDays` 认为这天没完成 ⇒ 跨过午夜后**每 5 分钟重收同一天**（`tickMinutes` 默认 5）；
- 手动路径（`index.js:752-756`）只写 `closedDays`，**不写 `closedStamps`**
  ⇒ 「收口后回捞补进新事件要重收」的判据要求 `closedAt > 0`，永远不成立
  ⇒ 11-12 收口于 15:51、事件写到 23:59，**2,306 条（60.6%，含 291 条 assistant / 38 条 user）没进任何产物**。

**修**：`lib/time.js` 新增 `applyCloseLedger()` 作为唯一台账入口，`closedDays` 与 `closedStamps` 同写；
手动收口先 `flushNow()` 再量 mtime。新增 `tests/p11-close-ledger.test.mjs`（7 条）锁住两个方向：
连跑两次 tick 只收一次、收口后事件变新必须重收、拿不到 mtime 时保守不重收。

### 数据面

- **单日上限的「播种」是死代码**（`ingest.js:224-226` 先把 counts 写进去，`:264` 的播种恒假）⇒
  上限实际是「每进程 5000 条」，重启归零。改为在 `flush` 按磁盘已有行数判余量，写成功才记 `dropped`。
- **`evidenceStale` 只进不出**：只在 `stale>0` 时回写、且只写 index 不写页 ⇒ 实测 21/75 条误标
  （22 个 ref 全部可查）。改为无条件回写（含 0）并同步事实页。
- **`note` 类 14 条不进 `MEMORY.md`**（头部写 67 条、正文只列 53 条）。增「其他记录」分组。
- **工具失败信号断链**：`ok` 只写在 `toolresult`，而判据要求 `tool.ok===false` ⇒ failures 恒 0。改判据。

### 安全面

- **面板 9 条路由绕过宿主鉴权**：实测宿主 `/api`→401，而 `/chronicle/api/facts`→200/16.7 KB，
  POST 与伪造 `Host` 均受理（DNS rebinding 可远程读）。新增 `guardPanelRequest`：仅回环 peer +
  回环 Host + GET/HEAD；配置 `panelGuard` 默认 `loopback`，`off` 是显式逃生门。
- **`export_rules` 描述 opt-in、实际默认写盘** ⇒ 改为 `write === true` 才写。
- **卸载后仍可写盘**：`retryRoutes` 定时器与其补注册的路由收进 `ctx.effect`；
  `disposed` 下沉到 `doFlush / runTick / backfillTarget / 事件入口`。

### 口径与自检

- 注入预算三套口径（代码 ×2=160／disclosure 80／Schema「token」）⇒ 统一为字符，`injectBudget` 即真实上限；
  并按「最近在做的事同项目」优先取事实（原来取数组第一个，与当前任务无关）。
- **LLM 档无超时**：provider 挂起会让 `closing=true` 永久卡住收口。加 `withTimeout`（`llmTimeout` 默认 120 s）；
  `disclosure` 增 `llmEgress`，写明出境内容、规模与「跟随宿主模型」。
- **`keepDays` 是死键** ⇒ 落地 `pruneEventDays()`（默认 0 仍不清理），启动时执行并记入 `state.prunedDays`。
- **丢弃计数把累计当今日** ⇒ 按天记账（`state.droppedByDay`），面板与体检分「今天/累计」；
  体检新增三项：已收口缺时间戳、待收口/重收天、`evidenceStale` 自相矛盾（假标记的典型形态）。

### 产物与性能

- 事实页**全量重写**（76 页 ≈108 ms，1000 条 ≈1.4 s）⇒ 改增量：逐页比对，只写变化页；
  `MEMORY.md` 去掉生成时间戳并做比对后再写 ⇒ 同样内容不再制造 diff / 提交。
- 检索 IDF 用 WeakMap 按语料数组缓存；面板 `getCorpus(0)` 改回 60 s TTL（原来每请求全量刷语料）。
- 脱敏补 3 类：`sk_live_…`、`Authorization: Basic …`、`scheme://user:pw@host`
  （userinfo 排在 email 之前，避免口令段被当邮箱归错类）。
- 幽灵工具引用 `chronicle_read_fact`（并不存在）改为直接指向 `vault/facts/<id>.md`；
  低分条目不再同时出现在四块与「低分流水」。

### 测试

176 → **208 条全绿**（新增 32 条：收口台账 7 / 数据面 5 / 守卫 9 / 口径与自检 6 / 产物 5）。

### 已知未做

- `toolresult` 现在只用于失败计数，其余字段仍无人消费（占 43.6% 行数 / 27% 字节）。要不要砍掉是产品决策。
- 检索仍是 O(n) 全量打分（IDF 已缓存）。1 年 ≈280 ms/次，够用；倒排索引留到真痛再说。

---

## 2.3.1 — 2026-11-11

**修根因核验一直没生效 —— v2.2.2 改错了地方。**

### 现场

用 LLM 档收口 2026-11-11，日结与四块都正常，但那条坑的根因仍是：

> 根因：尚未定位（模型推断「手写知识命中时优先级高于手册正文，导致手册被挡。」，原文无据）

而**原文里明明写着**「我原来让手写知识优先于手册，命中即返回」。

### 根因一：v2.2.2 的修复静默失效

v2.2.2 我把 `textByRef` 加在 `lib/close.js` 的 `scoreDayWithLlm({ turns, ... })` 处 ——
**但 close.js 里根本没有 scoreDayWithLlm 调用**（它调的是 `enhance` 回调），
所以那次 `String.replace` **一个字符都没替换**，而我还以为改好了。

于是 `buildTurnTextIndex` 被 import 却**从没被调用**（import 了但零消费者 ——
与审计 P1-1 同类问题，我自己又犯了一次），`textByRef` 一直是 undefined，
核验退回「纲要头 300 字」⇒ 命中率 45% < 50% ⇒ 降级。

**修**：走真实链路 `close.js → enhance({turns, textByRef}) → index.js → scoreDayWithLlm`。

实测差别（同一份真实数据）：

```
纲要头 → 根因：尚未定位（模型推断…，原文无据）   ← 误判
原文   → 根因：手写知识命中时优先级高于手册正文，导致手册被挡。  ← 核验通过
```

### 根因二：判据本身太脆

「二字组逐个计数 ≥ 50%」会被**切分伪影**带偏：「优先级」切出 时优/先级/级高，
这些跨词边界的碎片几乎不可能出现在原文里（原文写的是「优先于」）。
真实数据那次 55% 刚过线，纯属运气。

**改成三条判据**（任一成立即算有依据）：

1. **英文标识符**命中（webServer / ctx.timer…）—— 最强信号
2. **连续公共子串 ≥ 6 字** —— 顺序一致
3. **实词覆盖率 ≥ 50%** —— 切掉虚词后按词袋看，**不要求顺序**（模型会重组语序）
   外加**模糊匹配**（允许 1 个字不同）：「优先级」vs「优先于」

阈值仍是保守的（宁可标未核验也不放行猜测）。已知边界写进了代码注释：
若模型只在原文提过一次且措辞差异大，覆盖率可能落在 0.4–0.5 之间被误判未核验 ——
这是有意的偏向。

### 176 条测试全绿（新增 6 条）

- 证据窗：用原文核到、用纲要头核不到（回归守卫）
- **enhance 链路必须把 textByRef 传下去**（卡「改错地方」这类静默失效）
- 判据：连续子串 / 英文标识符 / 无重叠猜测必须被拦下

## 2.3.0 — 2026-11-11

**修「宿主是中文，面板导航却是英文」。**

### 根因：我读的是浏览器/OS 的语言，不是 DSH 的界面语言

之前的语言检测是：

\`\`\`js
document.documentElement.lang  →  navigator.language
\`\`\`

这两个都是**浏览器/OS**的语言。DSH 的界面语言是**宿主自己的设置**，
Electron 应用里两者完全对不上 —— 宿主界面中文、\"navigator.language\" 却是 en-US，
于是面板显示英文。

### 修法：用宿主 locale 服务

宿主提供 \`locale\` 服务（\`ctx.locale\`）：

\`\`\`ts
type LocaleSnapshot = { active: LocaleId; locales: readonly LocaleDefinition[]; revision: number }
\`\`\`

\`snapshot.active\` 就是宿主界面当前的语言。新的优先级：

1. 配置 \`uiLocale\`（手动指定，zh / en）
2. **宿主 locale 服务的 active**
3. \`document.lang\` → \`navigator.language\`（兜底）

并且**订阅**它 —— 用户在设置里切语言时面板跟着切，不用重开插件。
订阅放在 Panel 里（用 \`useState\` 存），因为模块级变量改了不会触发 React 重渲染。

\`package.json\` 的 \`dsh.client.inject\` 补 \`@deepseek-ai/dsh-client-locale\`（服务的提供方）。

### 顺带修掉测试脚手架的三个问题

这三个都是「假 React 与真实 React 不一致」，之前没暴露是因为断言太松：

1. **useEffect 从不执行** —— 订阅逻辑根本测不到，只能靠代码审查
2. **\`__resetSlots\` 没清空 state 槽** —— 上一个测试的 \`effectDeps\` 让下一个测试的
   useEffect 直接被跳过（deps 没变就早退）
3. **每次渲染都把 hook 游标往后推** —— 真实 React 复用同一批 hook 槽，
   不拨回的话第二趟渲染读到全新槽，state 全丢

修完才能真正验证「宿主语言驱动面板」。

### 171 条测试全绿（新增 2 条：宿主 active=zh → 面板中文；active=en → 面板英文）

## 2.2.2 — 2026-11-10

## 2.2.2 — 2026-11-10

**修我在 P1-11 修复时引入的回归：根因核验的证据窗变成了空。**

### 现场

用 LLM 档收口 2026-11-10，日结正常产出（四块也在），但**三个坑的根因全是**
「尚未定位（无法取到原文，未核验）」。

### 根因：我在 P1-11 把证据窗写成了纲要里不存在的字段

P1-11 的本意是「证据窗扩到助手全文」，我写的是：

```js
[turn.user, turn.assistant]   // ← 纲要里根本没有这两个字段
```

但 `buildTurns()` 返回的是 `condense()` 后的**纲要**，
它只产出 `userHead` / `assistantHead`（各 300 字），
**没有 `user` / `assistant`** ⇒ 永远取到空串 ⇒ 所有根因被判「未核验」。

**我把证据窗从「头 300 字」改成了「零」。**

### 修法

新增 `buildTurnTextIndex(rows)`：从**原始事件行**建 `ref → 完整原文` 的索引，
轮次归属与 `buildTurns` **完全一致**（ref 用**用户行**的 seq，不是助手行的）。
实测 43/43 轮全部命中，平均 1559 字原文。

核验时用原文索引；没有就退回纲要的头（不再退回空）。

### 169 条测试全绿（新增 4 条）

- 原文索引的 ref 用用户行 seq
- **纲要里没有 user/assistant 字段**（把这条回归写死）
- 根因核验：原文有依据就通过，取不到才降级


## 2.2.1 — 2026-11-10

**修「用 LLM 档收口今天」失败：输出被 maxTokens 截断，整天的工作内容全丢。**

现场：`已收口 2026-11-10（42 条）… ⚠️ LLM 档没生效，已退回规则分：输出不是 JSON（输出被 maxTokens 截断）`

### 根因一：对象格式**没有任何抢救路径**

prompt 要的是对象格式：

```json
{"summary":"…","projects":[…],"decisions":[…],"pitfalls":[…],
 "rejected":[…],"conventions":[…],"questions":[…],"threads":[…]}
```

- `extractJsonObject` 靠「首个 `{` 到**末个** `}`」切片 ⇒ 被截断（缺收尾 `}`）必然解析失败
- `salvageObjects` **只扫 `[数组]` 里的顶层对象** ⇒ 对**对象**格式完全无效

结果：42 轮的工作内容全丢，退回规则分，日结空、四块空。

**修**：新增 `salvageDigestObject()` —— ① `summary` 在最前面，几乎不可能被截掉，正则直接捞；
② 每个数组各扫一遍，能独立解析的对象留下。半截的对象（解析不了）跳过，符合预期。

### 根因二：maxTokens 写死 8000

42 轮时不够（11-09 的 25 轮够用）。改成按轮数给：

```js
maxTokens = min(32000, max(8000, 8000 + turns.length * 350))
```

42 轮 → 22700。

### 顺带修掉一个**自检误报**

`⚠ 2026-11-10：条目都有 section 标签，但四块为空 —— 渲染会退回平铺条目`

实际上周文件**渲染是对的**（四块都在）—— 渲染层有兜底，能从条目的 `section` 标签重建。
但自检不知道有兜底，于是报假警；而**事实层拿不到分组信息**（它读的是 `sections`）。

**修**：规则档也产出 `sections`（按条目的 `section` 标签分组）。既让自检说实话，也让事实层拿到分组。

### 166 条测试全绿（新增 3 条）

- 对象格式被截断：summary 与各数组能抢救，且抢救结果能过 `normalizeDigest`
- 完整 JSON 不走抢救路径
- 规则档也产出四块结构

## 2.2.0 — 2026-11-10

**侧栏里「起居注」标签前的那个图标，换成用户提供的三片竹简。**

### 先查清了那个图标到底是谁画的

宿主包里读出来（`dsh-client-ui-sidebar-right/lib/client.js` + dockkit）：

```jsx
// 标签 chip —— 只有标题槽的内容，宿主自己不加任何图标
children: [ jsx(iw, { children: r.renderTabTitle?.(I) ?? I.title }), 关闭按钮 ]

// 指南卡片 —— 不给 icon 就用默认的立方体占位符
const Icon = entry.icon ?? CubeGlyph;
jsx(Icon, { size: description === void 0 ? 22 : 26,
             className: entry.icon === void 0 ? placeholderInk : void 0 })
```

标签类型注册（`sidebarRightTabs.register`）只有 `{id, kind, title, guide}`，**没有 icon 字段**；
`icon` 只存在于 `guide[]` 条目里。

所以那个图标有两条来路，两条都得由插件自己给：
- 指南卡片 → 之前没给 `icon`，显示的是宿主的默认立方体占位符
- 标签 chip → 宿主只渲染标题槽的内容，图标得自己画在标题槽里

### 改法

- 客户端新增 `ChronicleIcon` 组件：**内联 SVG**（几何与 `icon.svg` 逐值一致：
  底板 `#2E3138` / 竹色 `#B39B77` / 米色 `#F1E7D4`）
  - 不用 `<img src="icon.svg">`：面板跑在 web 端，插件静态文件没有公开 URL
  - 内联还能跟着主题走
- `guide[]` 条目加 `icon: ChronicleIcon`（22px）
- 标题槽改成 `[<ChronicleIcon size=16/>, '起居注']`（16px）
- `package.json` 补顶层 `icon: "./icon.svg"`（插件管理器/市场列表读它，
  与 `dsh-better-sidebar` / `dsh-context` / `dsh-ops` 的写法一致）

### 顺带修掉测试脚手架的一个 bug

假 React 的 `createElement` 和 `renderToLog` 各 push 一次 `log.elements`，
**每个元素记了两遍**——数量断言全部翻倍（3 片竹简数成 6）。
之前没暴露是因为那些断言只查「在不在」，不查「有几个」。

### 163 条测试全绿（新增 1 条：断言标题槽里真有竹简 SVG，三片、米色条纹都在）

## 2.1.1 — 2026-11-10

**修图标：竖向竹简撑出了底板。**

上一版我把内边距做成 5.4%、底板圆角做成 25%，结果竖条几乎贴着底板边缘、
直接撞进圆角，视觉上就是「标志撑出底板」。

### 这次不估，用量

对你的参考图逐行扫描「底板色 ↔ 竹色」的颜色跃变，取 bbox 与 run-length：

| 参数 | 参考图实测 | 上一版（错） | 现在 |
|---|---|---|---|
| 内边距（左右/上下） | **15.4–15.6%** | 5.4% ❌ | **15.3%** ✅ |
| 单条宽 | 20.1% | 22.3% | 20.1% |
| 条间间隙 | 4.0% | 10.4% | 4.4% |
| 条形高 | 68.8% | 92.6% | 69.3% |
| 底板圆角 | **12.9%** | 25% ❌ | **12.9%**（rx=7.2/56） |

内边距原来只有参考图的三分之一，圆角比参考图圆一倍——两处错误叠加，
所以竖条必然顶穿圆角。

### 验证方式

用**同一套扫描方法**量新版渲染结果，与参考图对账（不是眼看）：

```
REF 你的图二   padding L 15.4% R 15.6% T 15.6% B 15.4%  bars 68.8%  gap 4.0%
NEW 新版       padding L 15.3% R 15.3% T 15.3% B 15.3%  bars 69.3%  gap 4.4%
```

### 一个如实说明

16px 下条间间隙只有 **0.64px**，三片会并成一块——**这是参考图本身的比例决定的**
（4% 间隙在 16px 必然亚像素）。底板与内边距在 16px 仍然清晰（2.14px），
所以小尺寸读作「一块记录板 + 米色条纹」，够用。

想要 16px 也能分出三片，得把间隙从 4% 加到 8% 以上——那就不再是你的图二了。

### 162 条测试全绿

## 2.1.0 — 2026-11-10

按 **DSH ENTRY 规范**做合规整改。用官方检查器跑出来的结论：

```
dsh-standards 1.6.9 · --scope entry --host-version 0.2.2-rc.1
Status: pass (exit 0) · Level: DSH-ENTRY recognized
blocking 0 · declared fields 5/5 · coverage 12/14
```

改前：`declared fields 1/5`、hygiene 3。改后：`5/5`、hygiene 1（唯一那条已按规范文档化）。

### 真 bug：模块作用域有 top-level await（DSC-10）

```js
const Schema = await import('@deepseek-ai/schemastery')  // ← 违规
```

它让每个 importer 的求值都等一次，宿主也没法挂清理钩子。规范 C-10 明确禁止。
改成同步 `createRequire`——schemastery 是 CJS/ESM 双入口，`require` 拿得到。

已验证**降级路径仍然有效**：在没有 schemastery 的环境里 import，插件照常加载、
10 个工具照常注册，只是没有 `Config`（无设置页）。

### 补齐 manifest 声明（5/5）

| 字段 | 改动 |
|---|---|
| `engines.dsh` | `">=0.2.1-rc.1"` → `">=0.2.2-0 <0.3.0"`（原来没有上界，未来 0.3 也会被认作兼容） |
| `peerDependencies["@deepseek-ai/dsh"]` | 新增，与 engines 同一区间（读 peer 的工具也要能看到） |
| `dsh.capabilities` | 新增：`tools:register`、`sessions:read`、`system-prompt:write`、`fs:read`、`network:egress` |
| `dsh.labels` | 新增 `prompt-modification`（因为确实往系统提示里追加内容） |
| `dsh.commitments` | 新增 9 条，逐条按代码事实填 |
| `dsh.disclosure` | 新增：`endpoints: []` / 保留策略 / 注入内容说明 |

剩下那条 WARN（C-11.5）是「`sessions:read` 与 `system-prompt:write` 静态扫不到」——
因为我用 `ctx.inject([...], injected => injected.get(...))` 拿服务，不是直接写
`ctx.systemPrompt.x()`。**声明是准确的，属于扫描器的静态边界**，已按规范要求在 README 说明。

### 国际化（中英双语 + 可覆盖）

- `locale/en.json` + `locale/zh.json`（市场列表的标题与描述），格式与生态一致
- 面板 UI 有完整的 zh/en 文案表；新增测试断言**两侧键集完全一致**（漏一个键就会在英文界面露出中文）
- 语言检测原来是 `navigator.language` 一把梭，现在三级优先：
  **配置 `uiLocale` → `document.documentElement.lang` → `navigator.language`**
- 新增配置项 `uiLocale`（`auto` / `zh` / `en`），由 `/chronicle/api/summary` 下发给面板
- 修了一个真设计问题：`setLocale` 原来只在 `load()` 里调用，**切视图重渲染就丢了**；改成渲染期从 state 同步

### README 补齐官方 checklist 要求的四节

原来只有「安装 / 工具 / 面板 / 数据 / 边界」，缺 **权限**、**配置**、**升级与卸载**、**常见问题**。
新增后共 8 个可查章节。权限一节写清 5 项能力、6 条不做的事、注入内容与保留策略。

### 其他

- GitHub 仓库加 topic：`dsh-plugin`、`deepseek-harness`、`chronicle`、`obsidian`
- README 里的「推荐」改为「装法」（避免被读成背书声明）

### 162 条测试全绿（新增 2 条：中英切换、auto 回落）

## 2.0.6 — 2026-11-10

**图标换成用户提供的「三片竹简」**（`source-起居注.svg`，CorelDRAW 导出，原文件保留在 `docs/brand/`）。
比我原来的「卷册」更贴「起居注」——竹简本身就是记录载体，三片并列天然有时序感。

### 相对原图只做两处非破坏性适配

**① 套生态约定的内缩圆角底**（`x=4 y=4 w=56 rx=14`，`#2E3138`）

已装插件都是这个规格（`dsh-theme-palette`、`dsh-rightbar-quicknav` 的 viewBox 都是 64×64 + 内缩底）。
裸图有两个问题：浅色底上 `#B39B77` on `#F5F6F8` 对比度偏低；图标边缘没有边界，会和面板糊在一起。

**② 竖片间隙 6.24% → 9.6%**

原间隙 30.09/482 单位，换算到 16px 只有 **1.0px**，三片会并成一块。
现在 1.5px，分得开。代价是每片视觉上略瘦，三片的节奏不变。

其余全按原图比例：书列宽 = 竖片宽的 37.6%；两条小横列在 73.8% 与 83.4% 处。

### 三张品牌图已用新图形重渲染

`banner-dark.png` / `banner-light.png`（1280×480 @2x）、`icon-512.png`（透明）。

README 头图照旧走 `<picture>` 按主题切换 + GitHub raw 绝对地址，`docs/brand/` 不进 npm 包。

### 160 条测试全绿

## 2.0.5 — 2026-11-10

新图标发到 npm（`exports["./icon"]` 随包发布，2.0.4 里还是旧图标）。

### 图标按 16px 可读性倒推重做

64 单位 viewBox 渲染到 16px 时 **1 单位 = 0.25px**，凡是小于 6 单位（1.5px）的元素都会糊。
旧图标在这个尺度上是失败的：

| 元素 | 旧 | 16px 下 | 新 | 16px 下 |
|---|---|---|---|---|
| 逐日条目 | 3 条 2.6px 细线 | 1.00px ⚠ 且间隙 1.25px 必糊 | 1 条 8 单位 | 2.00px ✅ |
| 卷轴书脊 | 6 单位 | 1.50px ⚠ | 8 单位 | 2.00px ✅ |
| 重要度标记 | 五角星 | ≈1px，只剩一个点 ❌ | **朱印方块** 13 单位 | 3.25px ✅ |

五角星在 16px 就是个像素点；方块至少还能看出是红的——所以换成朱印，
顺带把含义从「重要度」升级成「官修记录」，更贴「起居注」。

底色 `#23252A → #2E3138`：原来和侧栏深色底 `#1B1D21` 几乎同色，图标边缘和背景分不开。

### 新增品牌资产（不进 npm 包）

`docs/brand/` 里有深/浅两版头图（1280×480 @2x）、512px 透明位图、排版源 HTML。
头图是**浏览器渲染 HTML 后截图**得到的，不用 AI 生图——AI 会把「起居注」三个字写歪。

README 顶部用 `<picture>` 按主题切换，图走 GitHub raw 绝对地址；
`files` 只列 `docs/PLAN.md`，所以 150 kB 的图不会让每个装插件的人下载一遍。

### 160 条测试全绿

## 2.0.4 — 2026-11-10

**首个由 CI 用 OIDC 发布、带 provenance 的版本**（2.0.3 是本地 token 手动发的，无 attestation）。

### 修了一处会误导人的文档错误

README 原来只写「`dsh plugin --profile <profile> add dsh-chronicle`」，**这句不够**：
`dsh plugin` 只是把参数转发给 pnpm，**只装包、不启用**。装完插件不会出现在
`dsh.profile.bundles` 里，结果是「装着但 `chronicle_*` 工具全消失」。

现在 README 写清三步：装包 → 在「设置 → 插件」里**打开** → 重启进程。

### 无功能改动

本版代码与 2.0.3 完全一致，只改 README 与版本号。

它存在的意义是**验证 Trusted Publisher 真能跑通**——
OIDC 的凭据交换只在真正的 publish 时发生，`--dry-run` 不会触发，
所以除了真发一版没有别的验证办法。

验证通过后，本版应带上 `dist.attestations`（provenance）且 `_npmUser` 指向 CI。

## 2.0.3 — 2026-11-10

首发版本。仓库建起来、CI 跑通，**CI 当场抓出 2 个真问题**，所以把版本从 2.0.2 提到 2.0.3。

### CI 抓出的真 bug：`withTimeout` 的超时定时器不能 `unref`

```js
timer = setTimeout(() => reject(...), ms)
timer.unref()   // ← 这一行让保护等于没有
```

`unref()` 之后，如果这个定时器是**唯一的待办句柄**，事件循环会先变空、进程直接退出，
**超时根本没机会触发**。「只有一个巨无霸会话卡死」正是这种情况下最需要保护的场景。

本地复现：单挂一个 never-resolving promise 调 `withTimeout(never, 300)` ——
`unref` 版本进程直接退出，去掉后稳稳 300ms 触发。

`finally` 里会 `clearTimeout`，所以不 unref 不存在泄漏。

### CI 抓出的测试缺陷：`settledDays` 依赖时区

CI 跑在 UTC，而测试用 `new Date('2026-11-10T00:05:00+08:00')`——
在 UTC 下它的本地日期是 **11-09**，而 `dayKey` 取本地日期，于是断言全错。
改用本地构造器 `new Date(2026, 10, 10, 0, 5)`，任何时区都得到同一天。
已验：`TZ=UTC` / `TZ=America/New_York` / 本地 `+08:00` 三种时区全绿。

### 打包

`files` 去掉 `tests/`（128 kB 测试占包体 65%）：195.8 kB/47 文件 → **158.6 kB/35 文件**。

补 `repository` / `bugs` / `homepage`。

### CI / 发版

- `.github/workflows/ci.yml`：push/PR 跑语法、160 条测试（Node 22 + 24）、版本一致性、
  tarball 内容自检、**解包后独立导入**（证明不依赖仓库残余文件）
- `.github/workflows/publish.yml`：`v*` tag 触发 → verify → OIDC 发布（幂等：版本已存在则跳过）→ 建 Release

### 首发必须手动（npm 的已知限制）

npm **不支持为尚不存在的包预配置 Trusted Publisher**——
配置入口在 `npmjs.com/package/<name>/settings`，包不存在就没有那个页面。
（[npm/documentation#1926](https://github.com/npm/documentation/issues/1926) open、
[npm/cli#8544](https://github.com/npm/cli/issues/8544)："first publish 不在 MVP 里"）

所以顺序是：手动发首版 → 配 trusted publisher → 之后 tag 全自动。

### 160 条测试全绿

## 2.0.2 — 2026-11-10

用户第三次追问「全部修订完了吗」，逐条按审计原文核对，又发现 2 项没真修好。

### P1-16 规则导出：13 条里 12 条是插件自己的开发史（之前只是「看起来修了」）

我加了 `scope !== 'tool-self'` 过滤，但**这个分类器不认为设计决策属于工具自身**——
「六条产品决议锁定」「日报改固定四块结构」都被判成 `general`。
结果导出仍然是清一色本插件的事，贴进全局 AGENTS.md 就是噪音。

**改法不是继续猜分类，而是让事实自己暴露归属**：按 `project` 分节。

```
### 通用                     ← 项目无关的，排最前
### 项目：dsh-chronicle       ← 一眼看出这是本项目的坑
### 项目：wsl
```

工具新增 `project` 参数：传了就只导出该项目 + 通用条目。
用户想贴进哪个仓库的 AGENTS.md，自己决定带走哪些。

### P1-10 `cleanDetector` 只剥行首「就查」，内层残留

输出成「看到「流中无 content **就查** finish_reason…」→ 先查：…」——叠两层「查」。
现在内层的「就查」改成「时查」：「看到「流中无 content **时查** finish_reason…」→ 先查：…」。

### 这次核对的完整结论

| 项 | 状态 |
|---|---|
| P0-1 peer 走廊 | **撤回**（误报，宿主实装 0.2.2-rc.1 满足 ^0.2.1-rc.1） |
| P0-2~P0-13 | 已修 |
| P1-1~P1-19（除 P1-16） | 已修 |
| P1-16 | **本次才真修**（按项目分节） |
| P1-20 客户端零测试 | 已修（`tests/p9-client.test.mjs`，递归渲染整棵树） |
| P2-1~P2-20（除 P2-21） | 已修 |
| P2-21 面板检索记账 | **明确不改**，理由写在 `lib/api.js` |

P2-10（非法 closeAt 静默退回）随 v2.0.0 移除 closeAt 而**不再适用**。

### 158 条测试全绿

## 2.0.1 — 2026-11-10

**实体页从来没真正建过（P1-1 假完成）。**

`mergeGraph()` 返回的是 `{days, entities: 数字, edges: 数字}` 统计摘要，
不是节点列表；调用方却按 `graph.nodes` 取 ⇒ 恒为空数组 ⇒ `vault/entities/` 一直是空目录。
而我的单测自己构造了 `{nodes:[...]}`，正好绕过了这个形状错误。

修法：`persistEntityPages` 自己从 `graph/entities.json` + `edges.jsonl` 读，
不接受调用方传 graph。`close.js` 去掉那个错误参数。
顺带 `entitySlug` 去掉结尾 `.md`，否则 `CHANGELOG.md` 变成 `CHANGELOG.md.md`。

实测 13 个实体页已生成。

## 2.0.0 — 2026-11-10

**收口时机从「23:50 收当天」改为「跨过午夜后收昨天」（方案 B，用户拍板）。**

这是**破坏性变更**：`closeAt` 配置项已移除。

### 为什么改

固定时刻在当天还没结束时就把当天封了，带来三个问题：

1. **数据缝隙**：23:50–24:00 的工作没进当天，要靠「次日重提前一天」打补丁
2. **卖点落空**：23:50 时用户通常已不在电脑前，「当晚能看到日结」基本不成立
3. **关机语义混乱**：关机就等于错过，只能靠下次启动补偿

收口的本质是问「**这一天过完了吗**」——只有过了 00:00 才有确定答案。

### 改法

`settledDays({ now, daysWithEvents, closedDays, dayStamps, closedStamps })` 取代
`closeDecision` + `catchUpDays`：

- **永远不收今天**（`day >= today` 直接跳过）
- 跨过午夜后第一次 tick 就收昨天
- 关机不丢数据（开机第一件事就是补收，与关了几小时无关）
- `lookback` 从 7 天放宽到 **30 天**（关机可以很久）

### 顺带修掉一个隐患：收口后回捞补进新事件

回捞是后台分批跑的，完全可能在 D 已收口之后才找到 D 的旧会话。
那时周文件是旧的，但 `closedDays` 里已经有 D ⇒ 永远不刷新。

现在记 `closedStamps[day]` = 收口那一刻的事件文件 mtime，
下次 tick 发现 `dayStamps[day] > closedStamps[day]` 就**重收**，
并在 `chronicle_ping` 的 `revisited` 字段里报出来。

### 删掉的代码

- `closeMinutes` / `closeAtToday` / `closeDecision` / `catchUpDays` / `isValidCloseAt`
- `lib/close.js` 的 `previousDay()` 与「收 D 时顺带重提 D-1」补丁
  —— 方案 B 下那一天已经完整结束，不存在「之后才写进来的事件」
- `scoreEntriesOf()`（只被上面那个补丁用）

### 配置变化

`closeAt` 移除。旧配置里的值会被忽略；`chronicle_ping` 现在显示
「收口 次日首次启动收昨天（跨过午夜）」，`closeMode: 'next-day'`。

### 测试

155 条全绿。时间相关测试全部重写为方案 B 语义，新增 6 条：

- 23:59 也不收今天
- 跨过午夜后收昨天
- 关机 5 天全部补齐
- 已收口不重复收
- 收口后回捞补进新事件要重收
- lookback 截断要能看见

## 1.3.0 — 2026-11-10

面板「近期」改为按天时间轴（用户实测：「近期里没有时间轴」）。

旧版把 7 天的条目按板块平铺混在一起，跨天不分区，看不出哪件事是哪天做的；
而且 `renderGrouped` 只取第一个 `daySummary`，其余天的日结被丢弃。

新版：`/recent` 返回 `dayList`（按天分组，每天带 summary/count/entries），
面板每天一块 = 日期 + 星期 + 条数 → 当天日结 → 按板块分组的条目。
缺日结时提示「用 llm 档收口那天即可生成」，不留白。

## 1.2.0 — 2026-11-10

补齐审计剩下的 7 项（我前面两次说「全部修订完成」都是过头话，这次才真正收尾）。

### P1-11 根因核验：取不到原文时不能放行

原来是 `if (!source) continue` —— **核验不到就原样通过**，等于「未核验冒充结论」。
现在改成保守标记 `根因：尚未定位（无法取到原文，未核验）` + `rootCauseUnverified`。

另外两处：

- **证据窗扩到助手全文**：原来只用 `userHead + assistantHead`（各截 300/100 字），
  写在助手正文后半段的真根因会被误杀。实测「插件工具表消失」的真根因
  `ctx.timer` 未 inject 正是这种情况。
- **替换正则修正**：原来是 `/^根因：[^·]+/`，根因本身含「·」时会把后面的
  「· 绕过：…」一起吞掉。改成按 `(?=·\s*绕过：|$)` 前瞻切分。

### P2-4 镜像增量读取

`refreshCorpus` 每 5 分钟全量重读所有周文件，52 周后就是 52 次读盘。
现在按 `mtime+size` 判断变没变，没变直接用缓存。实测 2ms → 0ms。
同时清理已被删除的周文件的缓存条目。

### P2-9 补收口被 lookback 截断的日子要能看见

`catchUpDays` 静默 `slice(-lookback)`，用户以为全补了其实没补。
改成返回 `{ days, dropped }`，并接进 `chronicle_ping` 的 `catchUpDropped` 字段。

> 没用「给数组挂属性」的写法 —— `deepEqual` 会把它当差异，脆且不显眼。

### P2-12 assistant 行补 `chars`

落盘时 `text` 被截到 2000 字，但原文长度丢了，体检分不清「真的短」还是「被截了」。

### P2-13 `cordis.patch.yml` 过期注释

原来写着「Client 半边在 P4 接入，现在刻意不声明」—— 面板早就上线了。
顺便把这次踩的坑写进注释：**`output.schema` 的 `type` 必须是单个字符串、
`additionalProperties` 必须是布尔，违反会让整条 `import failed` 并被自动摘出 profile。**

### P2-14 定时器释放改成幂等

`ctx.effect(() => ctx.inject(...))` 是否会把回调的返回值也登记成 effect，
取决于 cordis 的内部实现 —— 而宿主的 cordis 是打包过的，查不到。
**不猜**：cleanup 加 `stopped.done` 标志做成幂等，两种语义下调用两次都安全。

### P2-21 面板检索不记命中 —— 明确不改

面板是只读面（§11.5），GET 不能有写盘副作用。记 hits 要写
`data/facts/index.json` 和 `facts/*.md`，挂在 GET 上会让**浏览器预取 / 刷新 / 重放
把命中数刷虚**，hits 与 observations 一起失真。
代价：只有工具侧 `chronicle_search` 累加命中。影响很小 —— 会「召回」的场景本来
就是模型在对话里搜，不是人肉点面板。已在代码里写清这个取舍。

### 152 条测试全绿

新增：lookback 截断可见性、catchUpDays 新返回结构。

## 1.1.5 — 2026-11-10

### 存量事实补 `scope` 重算

16 条事实建库时还没有 `scope` 字段，`scope !== 'tool-self'` 恒真 ⇒
「tool-self 不进主索引」这条规则**永远不生效**。
改成每次 `mergeFactList` 全量重算（已被手工标 `tool-self` 的保留）。

### 注入行与规则导出的措辞

- 「先查：」补冒号（原来漏了，输出成「先查 插件工具表消失」）
- `whenClause` 抽成共享函数：句子里任何位置出现「评估 / 重评」就不再补「时重评」。
  模型会写「重新评估」「再评估」「重评」三种，原来只认两种 ⇒ 叠出
  「（若…再评估默认开启 时重评）」。

### 真机实测确认（v1.1.4）

- `chronicle_ping` / `facts` / `search` / `close(dryRun)` / `export_rules` 全部正常
- 面板 6 个 API 端点全部 200 且有真实数据（graph 7.9KB / viz 1.9KB / recent 14.9KB）
- 检索从 0 命中修到 8 命中，区分度 3.85 / 2.03 / 1.91
- 规则导出的「不要再提的方案」生效（P1-7a）

## 1.1.4 — 2026-11-10

**真正的启动失败根因找到了**（1.1.1 修的那三个客户端 bug 是真的，但不是致命原因）。

### 根因：我写的 `output.schema` 用了宿主不支持的 JSON Schema 构造

崩溃日志只写 `import failed`，看不出细节。用 `plugin_manager install_bundle` 重装时，
宿主把真实诊断吐出来了：

```
JsonSchemaError: unsupported JSON schema:
  schema.properties.scoringTarget.type must be a single type string (type arrays are not supported)
  schema.properties.lastClosedDay.type must be a single type string (type arrays are not supported)
  schema.properties.lastError.type must be a single type string (type arrays are not supported)
  schema.properties.llmError.type must be a single type string (type arrays are not supported)
  schema.properties.services.additionalProperties must be a boolean
  schema.properties.backfill.type must be a single type string (type arrays are not supported)
```

**是我为审计 P2-18「把 output.schema 写实」引入的。** 我用了
`type: ['string','null']`（联合类型）和 `additionalProperties: { type: 'boolean' }`，
DSH 都不支持。原来的空壳 `properties: {}` 反而能过——**「更严格」在别的校验器里可能是非法的**。

修法：全部改成单一 `type` + 布尔 `additionalProperties`。

### 第二层：schema 写实后，宿主会**真的按它校验输出**

重启后立刻撞上：

```
tool "chronicle_ping" returned invalid output: "value.lastError" must be a string
```

因为 ping 返回 `lastError: null`，而 schema 声明 `type: 'string'`。同类问题还有：

- `chronicle_doctor.weekFile` 实际是 boolean，schema 写成 string
- `chronicle_doctor.lastClosedDay` 返回 null
- `chronicle_close` 的 `dryRun` 预览没有 `closed` 字段，却被列为 required

全部修成：可空字段一律返回字符串、类型对齐实际值、非必需字段不进 required。

### 补上两层验证（这是根本）

新增 `tests/p10-schema.test.mjs`：

1. **本地复刻宿主校验器**：`type` 必须是单个字符串、`additionalProperties` 必须是布尔
2. **10 个工具的 schema 逐个过校验器**
3. **10 个工具的实际输出逐个过自己的 schema**（真的调 `execute()`）

第 3 条正是这次漏掉的环节——**schema 与输出必须双向验证**，只验 schema 合规不够。

### 另外：插件被 DSH 自动摘掉了

崩溃后 DSH 于 15:08 把 `dsh-chronicle` 从 profile 的
`dependencies` / `dsh.profile.bundles` / `cordis.patch.yml` 里全部移除（自保护行为）。
所以第二次重启时 `chronicle_ping` 是 `unknown tool` —— 不是代码问题，是**插件根本没被加载**。
已用 `plugin_manager install_bundle` 重新装回。

### 151 条测试全绿

## 1.1.1 — 2026-11-10

**用户重启后 DSH 启动失败。** 崩溃日志：

```
Error: web boot: 1 entry did not activate
dsh-chronicle: import failed (see console for the import error)

--- renderer console ---
Error: <svg> attribute height: Expected length, "auto".   ← 8 条
ReferenceError: focusOn is not defined
```

### 根因

**你在 15:03 重启时，我正改到一半** —— 编辑过程中的代码处于不一致状态
（`onSelect: focusOn` 已写入、`focusOn` 还没定义），抓到了中间态。
这是我的错：**改客户端代码期间没有告知「先别重启」**。

### 抓到三个真 bug（都已修）

1. **`<svg height="auto">`** —— 无效 SVG 属性，浏览器每帧报错。
   高度必须交给 CSS（`style.height = 'auto'`），不能作为 SVG 属性。
2. **I18N 表自引用 TDZ** —— 我用全局替换把 `'起居注'` → `T2('title')`，
   连 `I18N.zh` 表**内部**的 `title: '起居注'` 也被替换成 `T2('title')`，
   于是 `const T2` 初始化前就引用了自己 → `Cannot access 'T2' before initialization`。
   重写了整张表（表内只放字面量，只有 UI 代码调 `T2()`）。
3. **`focusOn is not defined`** —— 中间态造成，当前代码中 `focusOn`
   在 Panel 作用域内正确声明（901/914 行）。

### 补上客户端测试（这是根本原因）

**客户端 1152 行此前零测试**，所以「引用了不存在的变量」「给 SVG 传无效属性」
这类错误只有等重启才能发现。新增 `tests/p9-client.test.mjs`：

- 桩掉 `window.__ModuleLoader__` 拿 factory，用最小 React 实现（useState/useCallback/useRef/useEffect）
- 递归渲染整棵组件树（含 class 组件），**渲染期错误直接抛出**
- 断言：无 `<svg height="auto">`、tab 与正文槽双 key 注册、I18N 中英键集一致

实测这三条断言**正好**能抓住本次的三个 bug。

### 另外补上宿主激活测试

模拟宿主 `apply()`：断言 10 个工具全部注册、`output.schema` 非空壳、卸载路径不抛错。

### 附带修掉一个真实缺陷

**启动序列在卸载后不可取消**：`apply()` 返回后启动 IIFE 仍在写盘。
测试里表现为删临时目录撞 `ENOTEMPTY`（8 次跑 2 次红）。
加了 `disposed` 标志，卸载后启动序列立刻退出。

146 条测试全绿，连跑 8 次 0 失败。

### 教训

**客户端改动必须有能真跑渲染的测试，否则等于把验证推给用户的一次重启。**

## 1.1.0 — 2026-11-10

补齐 1.0.0 遗漏的 13 项（我上次声称「全部修订完成」是过头了，实际只做了约三分之二）。

### 数据一致性

- **镜像终于能重建 vault**（审计 P1-8）：`sectionsFromEntries` 提到共享模块 `lib/sections.js`，
  `renderWeek` 在 `sections` 为空时用它兜底。实测镜像里 `sections: []` 而 22/22 条目都带
  `section` 标签 —— 原来重渲染会退化成平铺条目，vault 重建不出来。
- **证据悬空标记**（P1-6）：收口后校验事实的 evidence 是否还在当期编年层，
  不在则标 `evidenceStale` 并写进事实页。实测 3/16 条（19%）回源即断。
- **near 合并不再丢新结论**（P1-4）：原来只并证据、不更新 statement/rationale，
  导致「同一坑再出现、这次根因已核实」时新根因被静默丢弃。
- **近重复匹配取最相似而非第一个**（P2-7），标题阈值 0.55 + 长度比 ≥0.7（P2-8）：
  实测「插件工具表消失 / 插件工具全部消失」应合、而
  「右栏面板无数据 / 右栏面板无数据且不跟主题」不该合（后者多带了不同现象）。

### 记忆系统闭环

- **LLM 打分磁盘缓存**（P1-13）：按 `(day, promptVersion)` 缓存，收口 D 不再对本周其它天重调模型。
  事件集变了（回捞补了新会话）缓存自动作废。原来成本 O(天数²) 且模型温度会改写已提交内容。
- **被否方案进规则导出**（P1-7a）：`- **不要再提 X**：Y（理由）`。
  这是 `rejected` 唯一能真正防「以后又提一遍」的地方。
- **问题生命周期**（P1-7b）：未答问题与后续决策标题重叠 ≥0.5 且答案不早于问题时，
  自动置 `answered` + `answeredBy`。原来问题永不关闭。
- **命中计数同步页面**（P1-12）：`bumpFactHits` 除了写索引也重写受影响的 `facts/*.md`，
  两处数字不再不同步。
- **实体页落地**（P1-1）：`entityRule`/`entityMinScore` 终于有消费者。
  `on-hit` 只给被召回过的实体建页，页内含「一起出现」与「提到它的记录」，
  用 Obsidian 双链把编年层与纪传体串起来。此前 `vault/entities/` 是永远的空白目录 ——
  而事实层还记着「被召回命中一次即建立关联」，等于记了一条关于系统自身的假事实。

### 宿主与体验

- **`systemPrompt` 改 `ctx.inject`**（P2-19）：原来一次性 `ctx.get`，服务晚到就永久失去上下文注入。
- **`backfill` 会话上限 200 → 1000**（P2-3）：磁盘有 435 个会话目录，硬编码 200 会静默截断。
- **10 个工具的 `output.schema` 全部写实**（P2-18）：原来全是 `properties: {}`，
  宿主校验通过但一个字段都没声明，程序化消费者无法依赖任何字段。
- **客户端自带 i18n**（P2-20）：面板文字全部走 `I18N` 表，按 `navigator.language` 中英切换。
  没有挂宿主 `locale` API —— 客户端代码在 asar 里是打包过的，**核实不到确切形状就不猜**。
- **规则导出默认落盘**（P1-17）：`write` 默认开，闭环的产物必须真的写进
  `vault/AGENTS.generated.md`，而不是只停在屏幕上。

### 测试

140 条全绿（新增 6 条：打分缓存命中/作废、实体页门槛、实体名 slug、实体页渲染、
问题自动关闭、答案不能早于问题）。

## 1.0.0 — 2026-11-10

**按 `docs/AUDIT-2026-11-10.md` 的 46 个问题逐条修订完毕。** 134 条测试全绿（新增 24 条审计回归）。

审计由三路独立代理完成（数据管线 / 记忆系统设计 / 宿主契约与客户端），主审逐条复核实测，
**撤回 1 条误报**（peer 走廊 X1 —— doctor 用的宿主基线过期）。

### 产品层：让它真的是「记忆系统」

- **事实层分区** `scope: general | tool-self`。审计实测：16 条事实**全部**来自插件自己的开发会话，
  而当天真干了活的另一个会话（WSL 迁移）产出 **0 条**。现在工具开发史进 `tool-self`，
  不进 `MEMORY.md` 主索引、不进规则导出。
- **普适性闸**：`projects`/`threads` 含具体量/路径/版本/条件时可升级为事实。
  WSL 那条（vhdx 51.04G→28.95G）现在能进库了。
  判据是**纯内容判定**（不按 project 名）——用户的工作项目本来就可能叫 dsh-chronicle。
- **注入行改成「一条约定 + 一个待避的坑」**，不再是编年层计数（那是流水账的元数据）。
- **检索修复**：建图用 `entry.files`、检索用 `entry.entities` —— 两套定义导致
  `entityHits`/`hopHit` **恒为 0**，公式里最重的两项从未生效。
  现在统一、加 IDF、权重重排（原来 `recency` 是 `lexical` 的 10 倍 ⇒ 旧的精确记录输给新的无关记录），
  并加单字回退（「上次那个坑」原来 0 命中）。
- **实现 `superseded` 冲突检测**：同标题 + 语义相反 ⇒ 旧事实置 superseded、规则导出自动跳过。
  这是记忆系统区别于日志系统的核心能力，此前只是声明字段。

### 数据层：把静默失效变成显式行为

- **修 `extractJsonObject` 的围栏正则**（`\s` 被 bash 吃掉成 `s`）——**我引入的回归**。
  它正是「日结永远是空的」的真正原因（此前误归因于 `filter()` 丢元数据）。
- **修 `focus: state.focus`**（focus 是另一个 useState）——**我引入的回归**，
  0.14.0 的「点事实行跳图谱定位」从上线起就是死的。
- **修 `occurrences` 累加**（我引入的回归）：改为由 timeline 按 `(day|ref)` 推导，
  重复收口 1→2→4 的非幂等消失。
- **事件上限从磁盘播种**，默认 400→5000。原先 `counts` 从不播种 ⇒ 上限实际是
  「每进程每次运行 400 条」（实测一天落 1169 行、丢 651 条，**丢的是会话尾部**）。
- **规则档补 section 映射**：默认档位 `rule` 下 `factsOfDay` 返回空 ⇒
  **事实库在默认配置下永远是空的**，且结构自检不告警（`labelled===0`）。
- **收口解耦**：收 D 时顺带重提 D-1，补上每天 23:50–24:00 那 10 分钟。
- **`closedDays` 集合**替代 `lastClosedDay`：原先所有 ≤ 它的日子被永久跳过
  （实测 11-05..11-08 有事件却永远不收口）。
- **脱敏**：支持带引号的键（`{"password":"…"}` 原来原样落盘并被 git 提交）、
  补厂商前缀与裸 UUID、阈值 16→6。
- **事实层幂等 + status 全量重算**（存量 10–11 条「假 repeated」被纠正）。
- **孤儿事实页归档**到 `facts/_superseded/`（实测 22 个 md vs 16 条索引）。

### 宿主与发布

- **路由守卫可复位**：`ctx.inject` 的回调会在服务变化时卸载重跑，原守卫不复位 ⇒
  webServer 重发布后面板永久 404，而 ping 仍报「已注册 9 条」（自检在撒谎）。
- **Boundary 有恢复路径**：原来一次异常后面板在本次宿主生命周期内永久报废。
- **定时器改 `ctx.inject`**（原来一次性 `ctx.get`，服务晚到就永久失去能力）。
- `backfillTimer` 收进 effect（卸载后仍写盘）、`backfillLoop` 加互斥（并发读同一游标）。
- `writeAtomic` 改 `unlink`（原来读临时文件什么也没干，残骸会被 git 提交进 vault）。
- 仿真 140 帧后可重启（原来永久冻结，`reheat()` 是死代码）；节点拖出不钉死；首帧空态区分。
- `git init` + 首次提交；README 同步到 1.0.0。

### 撤回的一条

`plugin_doctor` X1（peer 走廊 FAIL）**是误报** —— 从宿主 `app.asar` 解包实测：
宿主实装 `dsh-client-ui-sidebar-right@0.2.2-rc.1`，满足 `^0.2.1-rc.1`。
doctor 用的基线（0.2.1-alpha.1）已过期。**peer 区间不需要改。**

### 测试

134 条全绿。审计指出测试盲区在「宿主契约」与「客户端」，本次新增 24 条回归守卫
（围栏正则 / 普适性闸 / 检索 / 幂等 / 推翻 / 脱敏 / rule 档 section / 时间窗口 / 孤儿页）。

## 0.14.1 — 2026-11-10

补上反向联动：**图上点节点 → 跳到对应视图**。

| 点的节点 | 去哪里 | 效果 |
|---|---|---|
| 🟢 绿（事实/结论/坑） | 「事实」视图 | 该条**背景高亮** |
| 🟤 褐（文件） | 「检索」视图 | 用文件名搜出相关条目 |
| 🟠 黄（项目） | 「检索」视图 | 用项目名搜 |

现在两个方向都通了：事实/线索 → 图谱定位；图谱 → 事实/检索。

### 一个必须处理的细节：区分「点击」与「拖动」

节点本身要能拖（上一版加的），所以 `pointerup` 不能一律当成点击，
否则每拖一次节点就会误跳视图。做法：`pointerdown` 记下起点，
移动超过 **4px** 标记 `moved`，只有 `!moved` 才算点击。

### 已知边界

文件节点跳「检索」用的是文件名本身（如 `index.js`），会带出所有提到它的条目——
这不是精确的"文件详情页"，但比没反应好。真要精确得加 `/chronicle/api/file?name=`，
现在不值得。

110 条测试全绿（交互属渲染层，仍靠人工验证）。

## 0.14.0 — 2026-11-10

「事实 / 线索」两行的文字现在**可点**，点了直接跳到图谱并定位到那个节点。

### 交互

1. 在「事实」或「线索」里点任意一行
2. 自动切到「图谱」视图
3. 该节点**放大 1.6× + 绿色描边环**，900ms（等布局收敛）后**居中并缩放到 1.6×**
4. 图上方出现 `聚焦：回捞移出启动路径 [清除]`

### 实现要点

- 节点按**标题字符串**匹配（大小写不敏感）。图谱里的 `fact` 节点名就是事实标题，
  线索的标题也一致，所以这条链路不需要额外 id 映射。
- 居中用的是变换反解：`tx = 画布中心 − k × 节点坐标`，因为变换是
  `translate(tx,ty) scale(k)` 且以画布原点为基准。
- 延时 900ms 才居中，是因为仿真还没收敛时节点还在漂——太早居中会看到它又漂走。
- 顶部「清除」把 `focus` 置空，视图保持不动。

### 已知边界

若点击的标题在图上找不到（例如那条线索的事实节点被 `limit=80` 截掉），
只会切到图谱并显示聚焦文字，不会报错——**找不到就老实待在原地**，不假装定位成功。

110 条测试全绿（交互逻辑属渲染层，仍靠人工验证）。

## 0.13.2 — 2026-11-10

面板报错：`Cannot read properties of null (reading 'vx')`。

### 根因：在 setState 的 updater 里读 ref

```js
setView((value) => ({ ...value, x: panRef.current.vx + dx }))   // ❌
```

React 的 updater **延迟执行**。拖完松手时 `onPointerUp` 已经把 `panRef.current = null`，
updater 这时才跑，去读 `null.vx` —— 于是整块面板被 ErrorBoundary 接住，显示「起居室面板出错」。

### 修法

在调用 `setView` **之前**把 ref 的值取出来（`const pan = panRef.current`），
用局部变量算好 `nextX/nextY`，updater 只碰纯值：

```js
const pan = panRef.current
if (!pan) return
const nextX = pan.vx + event.clientX - pan.x
setView((value) => ({ ...value, x: nextX }))                    // ✅
```

顺手扫了 client.js 其余 `Ref.current` 的使用点，没有第二处在 updater 里读 ref。

### 教训

这条规则很硬：**updater 必须是纯函数，只能用 `value` 参数**。
一旦在它里面读 `ref` / 外部可变状态，就会出现「事件已结束、回调还没跑」的时序竞态——
而且只在真实交互时出现，静态检查与单测都抓不到。

110 条测试全绿。

## 0.13.1 — 2026-11-10

用户截图反馈：**「排版很乱，看不全」**。确实——左边标签被切、右边的「命中」被裁出画布、
`6/6` 压在条形上、柱图只看得见一根柱子。

### 根因：窄栏里用固定 viewBox 的 SVG

`viewBox="0 0 400 H"` + `width:100%` 在 300px 面板里会把所有坐标等比压到 0.75×，
10px 字变成 7.5px；我又有元素画在 `x=402`（超出 400），直接裁掉。

### 改成 HTML + flex

条形图/柱状图这类东西**不该用坐标系统画**，交给 flex 与百分比，浏览器自己分配宽度：

- 事实条：`label 30px + 轨道 flex:1 + 计数 34px`，三家分完剩余宽度
- 日柱：14 个 `flex:1` 的列，每列内部 `flex-direction:column`
- 线索条：`left/width` 用百分比定位在轨道里
- 只有**关系图**继续用 SVG——它需要缩放与坐标变换，那是 SVG 的强项

顺带砍掉「命中N」这一列（就是它被裁掉的），命中数留在「事实」视图里看。

### 用几何量测代替肉眼验收

本机没配视觉通道，`modlens` 不可用。改用浏览器量元素边界，比肉眼看更准：

| 面板宽度 | 溢出元素 | 被裁文字 | 总高 |
|---|---|---|---|
| 320px | 0 | 0 | 232px |
| 280px | 0 | 0 | 232px |
| 260px | 0 | 0 | 232px |
| 240px | 0 | 0 | 232px |

到 240px 仍无溢出、无裁字。这个方法以后可以复用：**验收排版不用截图，量 `getBoundingClientRect` 就够**。

### 一个教训

连续两版在「窄栏可视化」上翻车（0.13.0 的 SVG 溢出、0.12.0 的全是文件名），
共同点是**我先按"标准的图表怎么做"动手，没有先问"这个容器的宽度允许多少东西"**。

110 条测试全绿。

## 0.13.0 — 2026-11-09

按数据可视化工程师的评审落地图谱下方的三张图。评审的第一条判断是对的：
**语料只有 1 天，趋势图今天是装饰**，所以优先做「横截面」而不是「时间序列」。

### 架构：聚合放宿主、渲染放客户端

client.js 是浏览器模块，import 不到 `lib/`。所以新建 `lib/viz.js`（纯函数）
算聚合，新端点 `GET /chronicle/api/viz?days=14` 一次给齐三张图的数据，
客户端只负责画 SVG。好处：聚合能用 `node --test` 验数值，不引 DOM 环境。

### C1 · 事实构成 + 缺口横条（P0）

把 16 行长得一样的文本压成 5 行形状，条内左段=可用、右段=缺口：

```
坑    ██████████  6/6
决策  ████████░░  3/5
疑问  ░░░░░░░░░░  0/3
```

真实数据算出的结论直接写在图脚：**「5 条认知债（31%），其中 3 条是悬而未决的疑问」**。
这是唯一一张今天画出来就在告诉你一件不知道的事的图。

判定口径集中在 `FILL_CHECKS` 常量表：`暂无明确信号` / `未设定` 都算没填（不算敷衍过关），
疑问默认算债——改口径只改一处。

### C2 · 近 14 天堆叠柱（P1）

堆叠 4 类（项目/决策/坑/其余）。两个刻意的细节：

- **0 条的那天画 1px 基线块** —— 区分「这天没干活」和「这天没数据」
- **只在最高柱顶标数字**，轴只标首尾两个 `MM-DD`，14 根柱下逐根写日期必撞

头部顺带显示 `丢弃 651`（warn 色）——这是 `summary.dropped`，此前从未暴露。

### C3 · 跨天线索跨度（gated）

与柱图共用同一条日轴，`arcs.length === 0` 时**返回 null 而不是空框**
（空框会被误读成「接线漏了」，0.11.3 的教训）。当前数据为 0 条，等第二天。

### 图谱让位

340 → 300px，图例压成一行，新图才能在一屏里滚到。

### 砍掉的（评审建议，我同意）

召回漏斗（面板检索不记账，口径可疑）、图谱枢纽排行（会放大「全是文件名」这个已被否的表达）、
重要度直方图（只有 3 和 4 两档）、52 周日历（1 天数据=空白）、桑基图（单项目退化成一条线）。

### 测试

110 条全绿（新增 6 条纯函数测试：缺口判定、空白天占位、窗口过滤、
线索 gating、buildViz 组合）。

## 0.12.1 — 2026-11-09

数据可视化工程师评审时翻出两个「指标在撒谎」的问题，核实为真，已修。

### ① `status: repeated` 名不副实（12/16 条）

事实页标着「复现」，但 `timeline` 长度**全是 1**——因为同一天内的合并也被标了 `repeated`。
后果连锁：跨天线索（arcs）要求 ≥2 天，所以**永远为空**，而面板还在显示「复现」。

修法：
- `repeatedStatus(timeline)`：**只有 timeline 出现 ≥2 个不同日期才算 repeated**
- 新增 `occurrences` 计数：同一天被复述多次也算次数（timeline 按 `day|ref` 去重会抹掉它）
- 旧数据下次合并自动纠正（同一 id 再遇到就会重算状态）

### ② 面板从不显示「丢了多少事件」

`state.json` 里 `dropped: 651`——单日 400 条上限截断的累计，**用户完全不知道**。
现在 `summary` 端点返回 `dropped` 与 `sessions`（覆盖几个会话），这是记忆完整度的唯一指标。

### ③ 日结为何不显示

`index/2026-W46.json` 的 `summaries["2026-11-09"]` 是空串——规则档不产 summary，
LLM 档那次又因 `filter()` 丢元数据。面板顶部「日结」块因此从不渲染。待下次 LLM 收口恢复。

104 条测试全绿（含 two 条语义修正：同日合并 = single + occurrences 累加）。

## 0.12.0 — 2026-11-09

用户看图后提了三条：**不是动态的、没法缩放、节点全是文件名而不是条目关键字**。三条一起改。

### ① 图现在是动的

`makeSim()` 每帧 `step()` 一次，rAF 驱动 140 帧，alpha 逐帧降温（0.985），
能看见节点从圆周摊开、慢慢收敛到稳定位置的过程。

### ② 能缩放与平移

- **滚轮缩放** 0.4×–3×
- **拖背景平移**
- **拖节点**：按住某个点拖走，松手后重新升温（`reheat()`）继续收敛
- **双击复位**
- 节点半径随缩放同步放大，放大后标签才出现（`view.k >= 1.8` 时全部显示）

### ③ 节点不再只有文件名

新增 `attachFactNodes()`：把**事实**（决策 / 坑 / 约定 / 被否方案）作为节点挂进图，
并连到所属项目；项目节点不存在就补一个。颜色分三类：

| 颜色 | 含义 |
|---|---|
| 🟢 绿 `#4caf7d` | **结论与坑**（事实，图上的主角，始终显示标签） |
| 🟠 黄 | 项目 |
| 🟤 褐 | 文件 |

实测：**40 节点**（file 25 / llm 2 / **fact 13**）/ 88 边。
绿色节点现在长这样：`回捞移出启动路径`、`回捞卡在单个会话`、`纯 Markdown 落盘`、
`插件命名「起居注」`、`记录与记忆分离`……——这才是"我在想什么"，而不是"我改了哪些文件"。

### 顺带修掉一个时间炸弹测试

`summary.today` 断言写死 `2026-11-09`，跨过零点后（现在是 11-10）自然失败。
改成校验格式 + `>= 0`，不再依赖真实时钟。

104 条测试全绿。

## 0.11.3 — 2026-11-09

面板「图谱」一直显示「还没有实体：收口一次之后才会有图」，但磁盘上明明有 27 个实体。

### 根因：依赖没接线，而兜底把它伪装成「没数据」

`index.js` 只 `import { loadGraph }`，**没有把它传进 `createChronicleApi`**；
而 `api.graph` 里我写了 `typeof loadGraph === 'function' ? … : { nodes: [], edges: [], total: 0 }`
—— 于是漏接线被渲染成「还没有实体」，一个配置错误看起来像「数据还没生成」。

实测端点：

```
/chronicle/api/summary → 200 {"entries":22,"edges":75}
/chronicle/api/graph   → 200 {"nodes":[],"edges":[],"total":0}   ← 假的空
```

### 修法两条

1. **补接线**：`loadGraph: (limit) => loadGraph(dataDir, { limit })`
2. **删兜底，改成报错**：缺依赖时抛 `graph 视图未接线：createChronicleApi 缺少 loadGraph`，
   宁可面板上显示红字，也不要显示一个查不出问题在哪的空状态

### 新增回归守卫

`plugin-surface` 加一条静态接线测试：`index.js` 必须包含 `readFacts:` / `readArcs:` / `loadGraph:` 三处接线。
这类漏接线单元测试测不到（各模块都正常），只能靠这种结构断言兜住。

### 验证

```
接线后节点 27 边 75
index.js/file/15 · dsh-chronicle/llm/14 · CHANGELOG.md/file/13
缺依赖明确报错 ✅
```

103 条测试全绿。

## 0.11.2 — 2026-11-09

加结构自检：**产物退化了必须喊出来**。

### 为什么

0.11.0 的 `filter()` 丢元数据，整份周文件退回平铺条目，
但**文件照样生成、git 照样提交**——从外部看一切成功。
这类「出错的现象比正常更像正常」的故障，只能靠产物自检发现，
和 `ctx.timer` 未注入时工具静默消失是同一类。

### `structureWarnings(days)`

收口后检查三件事：

| 检查 | 触发条件 |
|---|---|
| 四块为空 | 条目有 `section` 标签，但 `sections` 为空（会被渲染成平铺条目） |
| 缺日结 | 当天有条目但 `summary` 为空 |
| 漏收录 | 有类型的条目没被任何板块的 refs 收录 |

结果作为 `warnings` 跟随收口返回，工具输出里以 `⚠ 结构自检：` 列出，
不再静默通过。

### 测试

102 条全绿（新增：三种异常各断言一次 + 正常结构不报警）。

## 0.11.1 — 2026-11-09

`mergeProjects()` 用 `filter()` 返回新数组，把挂在数组上的
`summary` / `sections` 元数据丢了 —— 整份周文件退回平铺条目，日结也消失。
修法两条：filter 后显式挂回元数据；新增 `sectionsFromEntries()` 从条目的
`section` 标签兜底重建四块。

## 0.11.0 — 2026-11-09

用户要「像截图那样的关系图谱」。加了面板第六个视图 **图谱**，零依赖力导向图。

### Host：`GET /chronicle/api/graph?limit=80`

`loadGraph()` 读 `entities.json` + `edges.jsonl`，按**度数**排序取前 N 个节点，
边只保留两端都在的。路由从 7 条变 8 条。

### Client：自己写力导向（不引 d3 / vis-network）

这个插件零第三方依赖，所以布局自己算：

- 初值按圆周均匀撒点
- 节点间 O(n²) 排斥（`1400/√step` 递减）+ 边的弹簧（理想长度 62）+ 向心引力
- **迭代 200 次后静态渲染**，不跑 requestAnimationFrame —— 28 个节点约 4ms，
  没必要每帧重排；面板重开时重算一次即可
- 半径 = `2.2 + 4.2 × 度数/最大度数`（越大越常被提及）
- 颜色：**绿 = 文件/产物**，**黄 = 概念/项目**（沿用主题色 warn / accent）
- 只给度数前 12 名画标签，其余靠 hover 的 `<title>`，避免标签糊成一片

### 真实数据长什么样

```
实体总数 28 | 边 73
index.js         file  度数 15
dsh-chronicle    llm   度数 15
CHANGELOG.md     file  度数 12
llm.js / score.js    度数 9
```

即：`index.js` 与 `dsh-chronicle` 是两个枢纽，`CHANGELOG.md` 次之——
和截图的形态一致（多数孤立点 + 少数辐条状枢纽）。

### 测试

99 条全绿（新增：graph 端点返回节点/边/total）。

## 0.10.1 — 2026-11-09

用户要求：HTML 面板里的 `★4` 直接显示成 `★★★★`。

- 面板条目改为 `'★'.repeat(importance)`（1–5 直接铺开，字距 1px 更成串）
- 鼠标悬停显示 `重要度 4/5`，避免只有星号时数不清
- 数值仍做 1–5 夹取，模型偶尔给出越界值也不会渲染成 7 颗星

**周文件仍保留 `★4` 写法**：Markdown 列表里 `★★★★` 会把行撑长，也不好 grep 与排序。

## 0.10.0 — 2026-11-09

面板补上最后两个视图：**事实** 与 **线索**。此前事实库只能靠工具查，看不见。

### Host：两个新端点

| 端点 | 内容 |
|---|---|
| `GET /chronicle/api/facts?kind=&project=` | 事实库（含 status 与 hits） |
| `GET /chronicle/api/arcs` | 跨天线索（含 span 与时间线） |

路由从 5 条变 7 条（6 exact + 1 prefix），单测同步更新。

### Client：五视图

`近期 / 检索 / 关联 / 事实 / 线索`

- **事实**：类型徽标（决策/约定/坑/被否/疑问）+ 标题 + `项目 · 状态 · 命中数` + 结论两行截断
- **线索**：标题 + `项目 · 跨 N 天 · 起止日期`
- 这两个视图不显示搜索框（各自带说明行），空态也分开写：
  「事实库还是空的：收口一次之后才会产出」「还没有跨天线索：同一件事至少要在两天里出现过」

### 为什么值得做这两个视图

事实层是这套东西**唯一区别于"日记"的部分**。看不见它，用户就只会把插件当日志用；
看见了 `命中数`，就能自己判断"这条有没有被用过"——那是唯一能证伪我的指标。

### 测试

98 条全绿（新增：facts/arcs 端点与 kind 过滤）。

## 0.9.3 — 2026-11-09

重启后重新收口，`expiresWhen` 的**产出率从 0 涨到 4/5、`detector` 6/6 全有**——
把字段改成必填（允许写「未设定」）这招有效。同时暴露两个新问题，都已修。

### ① 事实库一半是同一件事的两种说法

20 条事实里成对重复：

```
插件工具表消失        / 插件工具全部消失
回捞卡在单个会话      / 回捞长时间停在已读 1 个会话
右栏面板无数据        / 右栏面板无数据且不跟主题
```

原因：去重只看正文相似度（阈值 0.72），而模型对同一件事换说法时**正文不同、标题只差几个字**。
「插件工具表消失」vs「插件工具全部消失」标题相似度 0.57，刚好卡在阈值下。

修法两条：
- 标题相似度也算（阈值 0.5）
- **共享证据轮次 ⇒ 直接判同一件事**（最强信号，几乎不会误合）

实测：20 → **14 条**。

### ② 规则文案有拼装痕迹

```
（若产品定位…扩展为通用知识库时重新评估 时重评）   ← 叠了两层
看到「看到 X 就查 Y」                              ← 叠了两层"看到"
```

`expiresWhen` 本身常是完整句子（以「重新评估」结尾），我又补了个「时重评」。
修法：已是完整句子就原样用；`detector` 开头的「看到」先剥掉再拼。

### 当前成色（真实数据）

| 指标 | 数值 |
|---|---|
| 事实 | 14 条（约定 1 / 决策 5 / 坑 6 / 未答 2） |
| 决策带失效条件 | **4/5** |
| 坑带判别信号 | **6/6** |
| 导出规则 | 11 条（约定 1 + 决策 4 + 坑 6） |
| 跨天线索 | 0（只有一天数据） |

### 测试

97 条全绿（新增：标题近似也要合并、规则文案不叠词）。

## 0.9.2 — 2026-11-09

`chronicle_export_rules` 第一次真跑，导出 7 条。**判别信号的质量好于预期**：

```
看到「配置项可见但工具列表为空」→ 先查：插件工具表消失
看到「前端请求落到宿主默认 404 且响应体为空」→ 先查：右栏面板无数据
看到「报错信息里 JSON 开头正常但结尾缺失」→ 先查：LLM 输出被截断
```

但暴露三个问题，前两个已修。

### ① 旧事实的根因没被重算（3 条仍是「模型推断…原文无据」）

`webServer 未挂载` 的真实根因就是服务未就绪，0.9.1 的修复本该保留它——
但这条事实是在 0.9.1 **之前**生成的，索引里存的就是旧文本，导出只读索引不重算。

修法两条：
- **导出层收紧**：`尚未定位（模型推断「…」）` 在规则里裁成「根因未定位（原文无据）」。
  规则是要执行的，把猜测写进去比留空更糟。
- **合并自愈**：重算收口时，若旧事实的根因是「尚未定位」而新算的是已核实根因，**替换掉**。
  不用手工清库，再收口一次就修复。

### ② 章节之间缺空行

`- **纯 Markdown 落盘**：…` 紧跟 `### 踩过的坑`，部分 Markdown 渲染器不认标题。已补空行。

### ③ 决策一条都没导出：`expiresWhen` 产出率太低

3 条决策全部没有 `expiresWhen`，被「只导出结构性内容」的规则正确过滤掉了。
这说明是真问题：**字段产出率低，闭环就闭不上**。

修法：prompt 里把 `expiresWhen` 与 `detector` 改成**必填**，
允许写「未设定」「暂无明确信号」，但不许留空；并明确禁止"把现象复述一遍当信号"。

### 测试

95 条全绿（新增：合并自愈——旧「尚未定位」被新已核实根因替换）。

## 0.9.1 — 2026-11-09

事实层第一次真跑：**结构全对，但有两个机械偏差**。

### ① 项目数虚高（9 个项目，实际 2 个）

模型把 P0/P1/P2/P3/P4 每个阶段都当成一条「项目进展」，同一项目重复 7 行，
注入行因此显示「今天 9 个项目」。

修法：`mergeProjects()` 按名字合并，进展用「；」拼接（信息不丢），
并同步收敛 section 的 refs。实测 9 条 → 2 条。

### ② 根因核对出现假阴性（误杀真根因）

`webServer 未挂载` 那条的真实根因就是「服务未就绪」，却被标成「原文无据」——
核对只用中文二字组命中率，而原文说的是「插件先于 webServer 加载」，用词不同。

修法：**英文标识符优先**——根因里出现的 `webServer` / `ctx.timer` / `maxTokens`
这类标识符，只要在原文出现过一次就算有据；标识符不中再退回中文二字组命中率。

实测：`…调用 webServer…` 保留；`peer 依赖写法` 仍降级。

### 仍未修（低危，留观察）

`未答问题` 有 1 条误判：把「记录如何打标签」记成未答，其实后面答了。
这类需要读完整对话才能判定，机械规则做不了，先接受。

### 测试

94 条全绿（新增：项目合并、标识符命中不误杀）。

## 0.9.0 — 2026-11-09

用户要求「依次全部修订」，把上一轮提的 P5.0–P6 一次做完：**从"日报"升级成"可复用的决策与教训库"**。
92 条测试全绿。

### P5.0 事实层（`lib/facts.js`）

从四块里提炼**不随日期过期**的原子条目：

| 来源 | 事实类型 | 落点 |
|---|---|---|
| decisions | `decision` | `vault/facts/decision-*.md` |
| conventions | `convention`（约定与口径） | `vault/facts/convention-*.md` |
| pitfalls | `pitfall` | `vault/facts/pitfall-*.md` |
| rejected | `rejected`（被否方案） | `vault/facts/rejected-*.md` |
| questions | `question`（未答问题） | `vault/facts/question-*.md` |

外加 `vault/MEMORY.md`（人读索引：先读它再决定打开哪篇）与 `data/facts/index.json`（机器读）。
合并规则宁少勿滥：同 id ⇒ 升 `repeated`；相似度 ≥ 0.72 ⇒ 视为同一件事合并。

### P5.1 新字段（prompt 与归一一起改）

- `decisions[].expiresWhen` —— 这条决策**什么情况下要重评**
- `pitfalls[].detector` —— 下次看到**什么信号**就该怀疑是这个根因
- 新增三块：`rejected`（被否方案 + 否掉的理由）、`conventions`（规矩与口径）、`questions`（未答问题）
- 固定阅读顺序：项目 → 决策 → 约定 → 坑 → 被否 → 未答 → 其余

### P5.2 可信度与命中

`status`: `single`（一次得出）→ `repeated`（跨天/多处复现）→ `superseded`（被推翻）。
每个事实带 `hits`：**被检索命中一次就 +1**。这是判断"这套东西到底有没有用"的唯一指标——
一个月后命中数全是 0，说明提炼方向错了，该改 prompt 而不是加功能。

### P5.3 跨天线索（`lib/arcs.js`）

事实合并时会记 `timeline`（哪天、哪条证据）。同一件事出现在 ≥2 天 ⇒ 一条线索，
写进 `vault/arcs/<id>.md`，含时间线。例：

```
面板 404（2026-11-07 → 2026-11-09）
- 2026-11-07 · `a#1`
- 2026-11-09 · `a#9`
```

这是「按天记录 + 实体链接」独有的价值：单看每天只是三条互不相干的修复。

### P6 闭环：导出成能改变行为的规则（`lib/rules.js`）

`chronicle_export_rules` 把**约定**、**带失效条件的决策**、**带判别信号的坑**渲染成 Markdown，
可粘进 `AGENTS.md` 或技能文件；`write: true` 落盘到 `vault/AGENTS.generated.md`。

只导出结构性内容，不导出流水——没有 detector / expiresWhen 的条目不进来。
这是整套东西里唯一"有用性可证"的一步：日报没人读也就算了，能拦住下一次踩坑才算数。

### 新增四个工具

| 工具 | 用途 |
|---|---|
| `chronicle_facts` | 列事实（按类型/项目过滤），带 status 与命中数 |
| `chronicle_review` | 列**该复核的旧结论**：单次且超过两周未复现、或带重评条件 |
| `chronicle_export_rules` | 导出规则片段（可落盘） |
| `chronicle_capsule` | 时间胶囊：给未来的自己留一句话 |

### 测试

92 条全绿（新增 10 条：四块映射、合并升 repeated、相似合并、事实页与索引字段、
落盘三件套、命中计数、跨天线索、线索落盘、规则导出过滤、复核候选筛选）。

## 0.8.4 — 2026-11-09

试收口「昨天」（2026-11-08），返回：

```
未收口：empty-day（undefined）
```

### 结论：这是正确结果，不是故障

磁盘核实：`~/.dsh/sessions` 下 **mtime 落在 2026-11-08 的会话文件为 0 个**——
昨天这台机器没开过 DSH，没有任何对话可汇总。回捞也跑了，确实没东西可捞。

### 但表达有两处该修

1. **`（undefined）`**：`closeDay` 的早返回对象没带 `day`，调用方只能打印 undefined
2. **`empty-day` 不够清楚**：改成 `no-events`，工具输出直接说明
   「2026-11-08 没有任何会话活动，没有可收口的内容（已回捞，磁盘上也没有这一天的事件）」

### 测试

82 条全绿（断言里加了「未收口也要带回 day」）。

## 0.8.3 — 2026-11-09

项目标签上线后第一次真跑，**19 条里 16 条退化成了 `#default-workspace`**：

```
1 条 #WSL-迁移与磁盘优化 · 1 条 #dsh-chronicle · 19 条 #default-workspace
```

### 根因：兜底顺序排错了

prompt 要求每条带 `project`，但模型大量漏填；我在 close 里直接退到工作区名。
**漏填时该先拿项目名去条目内容里找，找不到才退工作区**——顺序反了。

### 两轮机械归属 `assignProjects()`

1. **文本匹配**：拿「项目进展」里的项目名（含按 `-_ ` 切出的词元），去条目的
   标题/结论/依据/实体里找，命中就以项目名归属
2. **单项目工作区兜底**：该工作区当天只出现过一个项目 ⇒ 这个工作区的记录都归它
3. 都不中才退回工作区名 —— 这时标签仍然有信息量（说明归属未定，但至少知道在哪工作区）

### 同一次运行里，根因核对真的抓住了一条

```
根因：尚未定位（模型推断「P1 中使用了不兼容的 peer 依赖写法」，原文无据）· 绕过：修正 peer 依赖声明
```

这条真实根因是 `ctx.timer` 没 inject。0.8.1 加的核对把它降级了，没有让它冒充结论。

### 测试

82 条全绿（新增：文本命中优先 / 两项目工作区无法判定退回工作区 / 单项目工作区兜底）。

## 0.8.2 — 2026-11-09

用户要「每条信息能看出属于哪个项目，最好有标签」。原来项目名只出现在「项目进展」标题里，
下面 6 条决策、8 个坑都没归属——你不知道「面板 404」是哪个项目的坑。

### ① 每条记录带 `project` 字段

prompt 里新增硬要求：`project` 必填，**取值必须是 projects 里出现过的 name 原样照抄**；
跨多个项目的写「多个项目」。这个字段会被渲染成标签，读者点它就能筛出同一项目的全部记录。

### ② 渲染成 Obsidian 标签

```
- #dsh-chronicle **★4 面板 404** — body 为空（default-workspace） · `a#4`
  - 根因：路由写成 Fetch 风格 · 绕过：按宿主形状重写
```

`tagOf()` 去掉空白与 `#[]|`（Obsidian 标签不允许），中文保留；`unknown` 不出标签。
在 Obsidian 里点 `#dsh-chronicle` 就能列出这个项目当天的全部记录，与实体页的 backlink 是两条互补的检索路径。

### ③ 面板显示项目 chip

每行标题前多一个灰色 `#项目` chip，视觉上立刻能分区。

### ④ 兜底

模型没给 `project` 时退回工作区名（`ws`），保证**每条都有可点的标签**，不出现空归属。

### 测试

81 条全绿（渲染断言里加了"每条记录要带项目标签"）。

## 0.8.1 — 2026-11-09

四块结构上线后第一次真跑：**形态对了，但有一条根因是编的**。

### 现象

> 坑：**插件工具集体消失**
> 根因：**P1 中使用了不兼容的 peer 依赖写法**

真实根因是 **`ctx.timer` 没有 inject**。peer 依赖问题是 P0 的事，且当时就修好了。
模型把两件事揉成一件，编了一个听起来很合理的根因。

### 为什么这条最要命

坑的根因是这份记录里**最值钱**的部分。编错的根因比"没定位"有害得多——
以后读到时，会照着错的方向去排查。prompt 里已写"不许伪造根因"，它照样编了。

### 机械核对

`verifyRootCauses()`：把根因切成中文二字组，去**该轮次的原文**（用户话 + 助手首句）里查；
命中率 < 50% 判为无依据 ⇒ 改写成

```
根因：尚未定位（模型推断「peer 依赖写法不兼容」，原文无据）· 绕过：…
```

推断内容保留作参考，但不冒充结论。每轮原文在 `scoreDayWithLlm` 里本来就有，
所以这一步零额外成本。

实测：真根因（`ctx.timer` 未 inject）**保留**，编的（peer 依赖）**降级**，
本来就写"尚未定位"的**不动**。

### 测试

81 条全绿（新增一条：三种情形各断言一次）。

## 0.8.0 — 2026-11-09

用户把「要什么」说死了：

> 1，今天做了哪些项目；2，双方交流有什么启发、得出了哪些有价值的结论、做出了什么决策；
> 3，踩了哪些坑、什么根因

所以 0.7.0 的「自由线索」还是太软——线索标题由模型自由发挥，四件事一混就又回到碎片。
**改成四个固定板块**，缺则留空数组：

```json
{
  "summary": "3–5 句日结",
  "projects":  [{ "name": "dsh-chronicle", "progress": "…", "ref": "…" }],
  "decisions": [{ "title": "…", "decision": "决定了什么", "why": "为什么这么定", "ref": "…" }],
  "pitfalls":  [{ "title": "…", "symptom": "现象", "rootCause": "根因", "fix": "怎么绕开", "ref": "…" }],
  "threads":   [{ "title": "…", "why": "…", "entries": [ … ] }]
}
```

### 三个刻意的约束

- **决策只收真正拍板或推翻旧结论的**，讨论过程不算
- **坑必须有根因**；没定位就写"尚未定位"，**不许伪造根因**
- 四个板块的每一条都要带 `ref`，编造的直接丢

### 渲染与注入

周文件按「项目进展 → 结论与决策 → 坑与根因 → 其余进展」固定顺序，
日结在最上面。注入那一行也变成信息性的：

```
[chronicle] 今天 3 个项目 · 2 条决策 · 4 个坑 · 最高分：…（11-09 ★4）
```

面板按同样四块分组，不再是按重要度打散的平铺列表。

### 测试

80 条全绿（新增/改写：四块解析与顺序锁死、决策与坑的字段落位、
根因文案出现在渲染里、注入行统计）。

## 0.7.0 — 2026-11-09

用户看完面板说了一句最要紧的话：

> **「主要是这些信息孤立来看毫无意义啊？」**

对。我把「日报」做成了**提交日志**：14 条里 8 条是"修复 XX"，
它们本来是同一件事的中间态，切成 14 块之后每条都读不懂——
「修复 webServer 挂载时序问题」单看，读者不知道它是为了什么存在的。

### 结构改了：从「条目清单」到「日结 + 线索」

模型输出从平铺数组改成对象：

```json
{
  "summary": "3–5 句日结：今天的主线、做成什么、卡在哪、还差什么",
  "threads": [
    { "title": "右侧栏面板：从空白到可用",
      "why": "你要求有面板，且要能跨工作区看",
      "entries": [ { "ref": "s-1#12", "title": "…", "claim": "…" } ] }
  ]
}
```

prompt 里写死了三条约束：
- summary **必须能脱离条目独立读懂**
- 线索 = 同一件事的连续动作，**过程性反复修复必须合并**，不许拆开
- 每条线索下只放有结论/决策的 3–6 条

### 渲染改了

周文件与面板都变成三层：**日结（引用块）→ 线索小标题 + 「为什么」→ 条目列表项**。
条目不再是一卡一个三级标题——那正是"孤立碎片"的形态。

没被任何线索收走的条目仍按原样列出（规则档、或模型漏归组），不静默丢。

### 兼容

旧格式（平铺数组）仍然能解析：`normalizeDigest` 拿不到 threads 就退回 `normalizeEntries`。
所以这次升级不会让已有的镜像与测试全崩。

### 测试

80 条全绿（新增 7 条：日结解析、线索归属、编造 ref 丢弃、无有效条目返回 null、
优先走日结结构、旧格式兼容、渲染后条目不再是独立小节）。

## 0.6.4 — 2026-11-09

后台化成功了（启动立刻可用），但卡在第二个会话：

```
回捞 2026-11-09 后台进行中 · 已读 1 个会话 / 0 条事件
```

3 分 45 秒还是「已读 1」——第二个会话把它拖死了。`deadlineMs` 只在**两个会话之间**检查，
一旦某个 `readSession` 自己不返回，整条链就停在那里。

### 单会话时限

- `withTimeout()` 包住 `listEvents` 与 `readSession`，单个会话预算 = 批次预算的一半
  （启动批次 12s ⇒ 单会话 6s；手动深度批次 45s ⇒ 单会话 8s 封顶）
- 超时的会话记 `slow` 计数并**继续下一个**：一个巨无霸不该拖住整条链
- `ping` 会显示 `跳过卡死 N 个`

### 测试

73 条全绿（新增：一个 `readSession` 永不返回时，后面的会话照读、卡死的记 slow）。

## 0.6.3 — 2026-11-09

上一批的「跳过 live + 先用 listEvents 筛」并没能救回来：

```
回捞 · 会话 0 · 事件 0 · 候选 165 · 当天无动静 2 · 超时截断
```

**15 秒只探测了 2 个候选** —— 说明 `listEvents` 也不便宜（它同样要解析整个日志）。
165 个候选 × 约 7 秒 ≈ 19 分钟，这条路本身就不通。

### 改成后台分批续补

- **启动不再 await 回捞**：`void backfillLoop(today)`，插件立刻可用
- **每批 12 秒**（手动深度补读 45 秒），跑到第 N 个就停，把游标写进
  `state.backfillCursor = { day, nextIndex }`
- **3 秒后自动续下一批**，直到 `done`
- 收口前只「推一批」（`void`），不阻塞收口
- `ping` 显示 `后台进行中 · 已读 N 个 · 进度 37/165` 或 `未完成（3 秒后续补）`

### 判断

回捞是**后台慢慢补齐**的事，不该出现在启动路径上。上一版把它做成同步阻塞，
注定和"启动要快"冲突——不是参数没调好，是位置放错了。

### 测试

72 条全绿（新增：从 startIndex 续读并给出下一批游标、deadline 已过立刻让位）。

## 0.6.2 — 2026-11-09

路由幂等修好了（ping 显示「面板 API 已注册 5 条」），但回捞仍然卡：

```
回捞 2026-11-09 · 会话 1 · 事件 0 · 候选 80 · 超时截断
```

**15 秒只读完 1 个会话**，而且那个会话当天事件数为 0 —— 它就是**当前这个会话**，
596 条事件、内容最大、`readSession` 最慢的那个。

### ① 默认跳过正在运行的会话

实时 `session/event` 本来就在采它们，回捞再读一遍完整日志纯属重复劳动，
而且恰好撞上最慢的那个。

- 启动/定时回捞：`skipLive: true`（默认）
- 手动收口：`skipLive: false` + 截止放宽到 45 秒，做一次深度补读

### ② 先用轻量清单筛掉「当天没动静」的会话

`listEvents(id)` 只返回 `{seq, type, time}` 不含正文，很便宜。
先用它判断这个会话当天有没有事件，没有就整条跳过 `readSession`——
这一条把「读 80 个会话的完整日志」降成「读 80 份清单 + 少数几份完整日志」。

拿不到清单时返回 `true`（宁可多读一个，也别漏掉当天的记录）。

### ③ 候选上限 80 → 200

既然贵的那一步已经被筛掉了，候选可以放宽。

### 测试

71 条全绿（新增：默认跳过 live 会话、当天无动静不读全文）。

## 0.6.1 — 2026-11-09

自检报出两条**自相矛盾的状态**，顺着查到两个真问题。

```
面板 API 未注册（registered）   ← ok=false 但 reason 说已注册
回捞 （还没跑）                 ← 其实正在跑
```

### ① 回捞没有截止时间，首次运行会长时间占住启动流程

`readSession()` 逐个读几十个会话，每个可能是 MB 级日志，串行读完要十几秒到几分钟。
期间 `lastBackfill` 还是 null，ping 只能显示"还没跑"；磁盘上也看不到任何回捞数据。

修法三件：
- **15 秒截止**：超时就停，报「超时截断（下次续补）」，不无限期卡住
- **边读边落盘**：每读 3 个会话回调一次，调用方立刻 flush，
  中途去看磁盘能看到增量，而不是永远 0
- **状态三态**：`进行中（已读 N 个会话 / M 条事件）` / 完成 / 出错，
  ping 现在能区分它到底在干什么

### ② 路由被注册两次，把 ok 覆写成 false

`ctx.inject` 可能因服务重新发布而回调第二次；再注册会撞 `Duplicate (kind, path)`，
于是 `report.ok` 从 true 变 false，而 `reason` 还留着上次的 `registered` ——
状态因此自相矛盾。

修法：`startRoutes` 幂等，已注册就跳过。

### 测试

69 条全绿（新增：超时中途停下并留话、边读边回调）。

## 0.6.0 — 2026-11-09

用户实测反馈：**「看不到其他对话和工作区」**。这是设计缺口，不是 bug。

### 根因

采集只订阅 `session/event` —— 它只在**进程内、有活动时**推送。
重启前的对话、其他工作区里当天没再动过的对话，一条都不会进来。
规划里写的「启动补偿回捞」我当初只做了"补哪一天"，没做"补哪些会话"。

### ① 跨工作区 / 跨对话：回捞

新增 `lib/backfill.js`，用宿主 `sessionQuery` 服务：

| 调用 | 用途 |
|---|---|
| `listSessions()` | 全部会话，含 `header.cwd`（工作区）与 `origin`（子代理） |
| `readSession(id)` | 完整事件流（含内容） |
| `readTitleSnapshots(ids)` | 对话标题 |

- 按**本地日窗口**裁事件，只收当天
- 只读一次（按天记账 `backfilledDays`），不每 tick 重读
- 会话数上限 80，跳过子代理（可配置）
- 单个会话读失败只记进 errors，不中断其它会话
- 启动时回捞今天；**每次收口前也回捞**；手动收口 `force` 强制回捞

### ② 归属：每条记录知道自己属于谁

- 采集/回捞时，事件行带 `cwd` 与 `ws`（cwd 最后一段）
- 轮次纲要带 `ws`，打分结果带 `ws`
- LLM prompt 多一列 `工作区:xxx`，让它能按工作区归纳
- 周文件 frontmatter 加 `workspaces: [...]`，正文加一行「按工作区：A 12 条 · B 3 条」
- 每条记录末尾标 ``工作区 `xxx` ``，`unknown` 不显示
- 面板每行的灰字带上工作区前缀
- 迁移兼容：老行没有 `ws` 时，用同会话任意一条带 `ws` 的行补上

### 测试

67 条全绿（新增 8 条：日窗口、工作区名提取、挑会话跳过子代理、
裁事件只收当天、多工作区都收进来、单会话失败不中断、sessionQuery 缺失报因、
渲染带 workspaces 与工作区标签）。

## 0.5.6 — 2026-11-09

第二次失败：`模型返回空文本`。一条 `text-delta` 都没有。

### 推断：思考吃满了预算

前一次是"输出被截断"（有正文，没写完），这次是"完全没有正文"——
两者指向同一件事：这是**思考模型**，预算先烧在 reasoning 上。

### 三处修改

1. **正文为空时退到 reasoning 里找 JSON**：`collectText` 现在分别收集
   `text-delta` 与 `reasoning-delta`；正文解析失败就试思考内容，
   成功则标注「正文为空，从思考内容里取到结果」。这是唯一能在"模型只想不说"时救回数据的路。
2. **自动压低思考档位**：`llm.resolveModelInfo(provider, model)` 取模型声明的最低一档
   `reasoning.efforts[0].id`，作为 `reasoningEffort` 传进去。
   打分这件事不需要深度思考——把 token 留给正文。
   解析不到就省略该字段（已单测：不传则请求里不出现）。
3. **上限 4000 → 8000**，并让空文本报错带上 `finish`：
   `模型没有返回任何内容（finish=max-tokens）：思考可能吃满了 8000 token 预算`。

### 测试

59 条全绿（新增：思考增量单独收不混进正文、正文为空时从思考救回、
传了 reasoningEffort 才带进请求）。

## 0.5.5 — 2026-11-09

LLM 档的失败原因终于可见了，而且它**不是**"不是 JSON"：

```
⚠️ LLM 档没生效，已退回规则分：输出不是 JSON：[{"ref":"…","title":"完成P4右侧栏面板并发布0.5.0",
```

模型确实吐了 JSON 数组，只是**输出被 maxTokens 截断**——2000 装不下 14 条，数组缺收尾 `]`。

### ① 上限放宽：2000 → 4000

14 条 × 约 150 token ≈ 2100，2000 是明显不够的。

### ② 抢救解析：不再因为尾巴破损丢掉整批

`salvageObjects()` 逐字符扫描顶层对象（处理字符串转义与嵌套），
只保留能独立 `JSON.parse` 的那些。完整解析失败时自动走这条路，
把已经写好的前缀保住，而不是 14 条全丢退回规则分。

`finish === 'max-tokens'` 时给结果打 `truncated` 标记，收口结果显示「已抢救 N 条」。

### ③ `collectText` 返回 `{ text, finish }`

以前把 finish 原因丢了；现在能区分「模型说完了」和「模型被截断」。三种失败文案保留：
`模型返回空文本` / `输出不是 JSON（输出被 maxTokens 截断）：…` / 校验后无有效条目。

### 测试

56 条全绿（新增：collectText 返回 finish、截断时抢救出 2/3 个对象、
scoreDayWithLlm 被截断仍返回可用条目并标 truncated）。

## 0.5.4 — 2026-11-09

面板终于拿到数据了（是真的 0 条，不是 404）。补一次收口后镜像有了 13 条。

### ① LLM 档静默降级 —— 让它说话

`chronicle_close { scoring: 'llm' }` 结果里写的是 `打分 rule`：LLM 路径抛了异常，
被 `enhance` 的 `catch` 吞掉返回空数组，外面完全看不出原因。**同一个毛病第三次出现**。

现在：
- `lib/llm.js` 三种失败各给具体文案：`模型返回空文本` / `输出不是 JSON：<前 120 字>` /
  `校验后无有效条目（模型给了 N 条…）`
- `enhance` 把错误留在 `llmError`
- 收口结果里追加 `⚠️ LLM 档没生效，已退回规则分：<原因>`
- `chronicle_ping` 也显示 `⚠️ LLM 上次失败：<原因>`

### ② 顺手去掉 `purpose`

`GenerateOptions.purpose` 的类型是 `keyof LlmRequestPurposeMap`，而那个接口是**空的**，
所以它实际是 `never`。我传了自定义字符串 `'chronicle-score'`，很可能就是调用失败的元凶
（未证实，下一个重启会看到真实报错）。

### 现状（真实运行）

| 能力 | 状态 |
|---|---|
| 采集（401 条/天，无重复无污染） | ✅ |
| 周文件 + git commit | ✅ |
| 实体图（17 实体 / 43 边） | ✅ |
| 面板三视图（13 条可见） | ✅ |
| 常驻一行注入 | ✅（实测出现在消息开头） |
| LLM 打分 | ❌ 静默降级，原因待下一次运行给出 |

### 测试

53 条全绿。

## 0.5.3 — 2026-11-09

面板仍然 404。这次不是猜的——自检直接给出了答案：

```
dsh-chronicle P4 v0.5.2
面板 API 未注册（webServer-unavailable）
```

### 根因：服务未就绪，不是服务缺失

`apply()` 里 `ctx.get('webServer')` 在**插件挂载那一刻**返回 `undefined`：资源树是异步加载的，
webserver 比插件晚就绪，于是整段注册被 `if` 静默跳过。外部只看到 404，里面一行日志都没有。

**和 0.2.1 的 `ctx.timer` 是同一类错，但性质不同**：那次是"没 inject 所以没有"，
这次是"就绪得太晚"。前者改声明，后者改时序。

### 修法：三段式

1. `ctx.inject(['webServer'], cb)` —— 服务已在就立即回调，否则等它出现再回调
   （`dsh-better-sidebar` 处理同一时序问题就是这么写的）
2. 宿主没有 `ctx.inject` 时，退回 `ctx.get` + `ctx.effect`
3. **第三道保险**：三次延迟重试（1s/3s/6s），前两条都没触发也能补上

注册结果仍写进 `routeReport`，`chronicle_ping` 显示「面板 API 已注册 5 条」或带原因。

### 顺带：0.5.2 的路由双份注册

4 条 `exact` + 1 条 `prefix` 全注册（不同 kind 的路径不冲突），
消除"prefix 路径归一化与预期不一致"这一变量；注册结果每一步都记进 report。

### 测试

53 条全绿。新增两条直接覆盖这次的故障：
- 「webServer 通过 inject 就绪时，路由真的注册上」——假 ctx 实现 inject 语义，
  断言注册 5 条、ping 显示「已注册 5 条」
- 「没有 webServer 时，自检明确报出原因而不是静默」

## 0.5.1 — 2026-11-09

装上后 tab 出现了，但**面板空白、样式不跟主题**。两处都是接口形状猜错，不是逻辑错。

### ① 路由形状：Fetch 风格 vs Node 风格

`webServer.register` 要的是
`{ kind: 'exact' | 'prefix', path, handler(req: IncomingMessage, res: ServerResponse) }`，
我按 Fetch 的 `{ method, handler(Request) → Response }` 写，`register` 直接抛错，
又被自己的 `try/catch` 吞掉 ⇒ **一条路由都没注册**，前端 `fetch('/chronicle/api/summary')`
落到 SPA fallback 拿回 HTML。

实测证据（旧版运行中）：

```
$ curl -s -o /dev/null -w "%{http_code} %{content_type}" http://127.0.0.1:6560/chronicle/api/summary
404
```

修法：改成**一条 prefix 路由** `/chronicle/api`，内部自己分派，用 `res.writeHead/end` 回 JSON。
注册点从 4 个减到 1 个，抛错面也少了。单测锁住形状（`kind`/`path`/handler 是 Node 风格）。

### ② 主题令牌名全是编的

我写的 `--dsw-alias-text-primary`、`--dsw-alias-bg-l2`、`--dsw-alias-brand`
在宿主里**根本不存在**，于是全部落到我写的深色 fallback ⇒ 不跟随主题。

真实名字（`cordis_inspect_query` client `Theme.listTokens` 清单）：

| 我写的 | 实际 |
|---|---|
| `--dsw-alias-text-primary` | `--dsw-alias-label-primary` |
| `--dsw-alias-text-secondary` | `--dsw-alias-label-secondary` |
| `--dsw-alias-bg-l2` | `--dsw-alias-bg-layer-2` |
| `--dsw-alias-brand` | `--dsw-alias-brand-primary` |

另外补了 `--dsw-alias-label-tertiary` / `--dsw-alias-label-primary-inverted` /
`--dsw-alias-interactive-bg-hover` / `--dsw-alias-state-warn-primary`。

### ③ 正文槽双 key + 错误态留证据

宿主按 `id` 还是按 `kind` 分发正文没有文档，两个 key 都注册（不同 key 不冲突）。
错误态现在会把「返回的不是 JSON：<前 80 字>」打出来——下次再落到 fallback 能一眼看出来，
而不是只显示"读不到数据"。

### 测试

50 条全绿（P4 单测改为 Node 风格 req/res，覆盖状态码、content-type、404、500）。

## 0.5.0 — 2026-11-09

P4：右侧栏面板。50 条测试全绿。

### Host：只读 JSON API

| 端点 | 用途 |
|---|---|
| `GET /chronicle/api/summary` | 条目数、边数、今日条数、最后一天 |
| `GET /chronicle/api/recent?days=7` | 时间窗口内的条目 |
| `GET /chronicle/api/search?q=` | 与 `chronicle_search` 同一函数 |
| `GET /chronicle/api/related?name=` | 实体邻居 + 相关记录 |

为什么用 `webServer.register` 路由而不是 Typert Remote：只读、同源、无 schema 生成需求，
而且处理器是纯函数，可以在单测里直接喂 `{ url }` 断言状态码与 body（已有 7 条覆盖）。

**硬约束落地**：面板的「检索」与模型的 `chronicle_search` 调同一个 `searchEntries()`，
不存在两套实现分叉。

### Client：右侧栏一个 tab，三个视图

- 视图：近期 / 检索 / 关联；只有一行搜索框，不塞进任何设置
- 挂载照既有契约：`sidebarRightTabs.register(...)` + `slots.register('sidebar.right.pane.tab')`
  + `sidebar.right.pane.tab.title`，三步任一步失败只 `console.warn`
- `React.Component` 错误边界包住面板；面板崩了会话页照常
- 全部颜色走宿主主题 token 并带 fallback，不自带样式表（避免和 theme-palette 打架）
- **只读**：面板不提供编辑、删除、收口按钮

### 未验证项（下次重启后才算数）

客户端半边没有运行时可验——`sidebarRightTabs` 的 `register` 参数形状是从
`dsh-better-sidebar` 的源码反推的（`id / kind / keepMounted / priority / title / guide`），
真实宿主是否照收，只有装上点开才知道。API 与纯逻辑均已单测覆盖。

## 0.4.0 — 2026-11-09

P3：检索召回 + 常驻一行注入。43 条测试全绿。

### 机器可读镜像

收口时额外写 `data/index/YYYY-Www.json`（条目带 `day`），检索不必解析 Markdown。
镜像写失败不拖住日报——它是派生物，不是真源。

### 三个按需工具

| 工具 | 用途 |
|---|---|
| `chronicle_today` | 某天（默认今天）的记录，按重要度降序 |
| `chronicle_search` | 跨天检索，返回带分数的条目与证据 ref |
| `chronicle_related` | 给实体名，返回图邻居 + 提到它的记录 |

### 检索算法（不装分词库、不做向量）

- 中文 **2-gram**，拉丁词按 `[a-z0-9_.-]` 切；查询与文档同一套切法
- 分数 = `3×实体精确命中 + 1.5×图2跳扩散 + 1.0×重要度/5 + 0.8×时间衰减 + 0.4×词法命中`
- 时间衰减 60 天半衰期；图扩散每跳 ×0.6
- 实体命中按「查询里点了这个名字」判定，不依赖 token 前缀（首版写成前缀判定，
  查询 `ingest.js` 永远拿不到实体分，单测当场抓到）

### 常驻注入：只有一行

```
[chronicle] 今天 7 条 · 最高分：修可读性：标题回退与结论洗 markdown（11-09 ★4）
```

- 当天没记录 ⇒ 返回空串，连这一行都不出现
- 硬预算 `injectBudget × 2` 字符（默认 160），超了截断
- 走 `systemPrompt.context({ name: 'chronicle-hint', order: 900, text })`，
  text 是**同步** provider，所以用 `injectText` 缓存：收口后、启动时、每 60 秒按需刷新

### 测试

43 条全绿（新增：中文 2-gram、实体压关键词、2 跳带出未点名记录、空查询、
衰减单调、2 跳权重递减、注入一行与预算、镜像读回）。

## 0.3.1 — 2026-11-09

第一次用真实大纲跑 LLM 档，从 prompt 里又抓到两个缺陷。

### ① `todo_write` 被误判成"改过的文件"

`WRITE_TOOLS` 正则里含 `write`，于是 `todo_write` 的参数 `{todos:[…]}` 被当成路径，
经过 `String(array)` 变成 `todos:[object Object],[object Object],…` 写进大纲，再由
prompt 喂给模型——纯噪音，还占 token。

修法：名字像写工具还不够，**参数也得像路径**（含分隔符或以扩展名结尾）。
`looksLikePath()` 同时用在采集侧与纲要侧，历史脏行也会被挡掉。

### ② prompt 缺「说:」列，模型只能照抄用户那四个字

原 prompt 只有 `用户话 | 工具 | 文件`。用户说「已经重启」时，模型没有任何证据知道
这一轮到底做了什么，只能把四个字换个说法。实测产出的标题全是 `★3 已经重启`。

修法：prompt 每行加一列 `说:<助手首句 100 字>`（先过 `sanitizeText` 洗掉 markdown）。
助手那句才是"到底做成了什么"的关键证据。

### 新增：`chronicle_close { scoring }`

单次覆盖打分档位，不必为了试一次 llm 去插件页改全局配置。

### 实测（真实大纲 + 真实数据）

7 轮 → 7 条全过校验 → `13 实体 / 39 边` → 周文件 + git commit。
条目从「★3 已经重启」变成「★4 定位重复行的根因：并发 flush」这种可读的东西。

> 说明：这一次的模型输出由助手自己按同一份 prompt 生成（当时宿主里还没有
> `scoring` 参数），所以校验/渲染/建图是真实跑通的，**网络通路仍只由假流单测覆盖**。

## 0.3.0 — 2026-11-09

P2：A 档 LLM 打分 + 实体图。**默认仍走规则档**，LLM 必须显式打开。

### 新增 `scoring: rule | llm`

- `rule`（默认）：纯规则，零成本，永远可用
- `llm`：让当前选中的模型整理一天，更准；**失败自动静默退回 rule**（`scoring` 会记成 `rule-fallback`）

三条硬约束：
1. **一天只调一次**，不是一轮一次 —— 省钱，且同一天口径一致
2. **只发纲要**，不发原文 —— 成本边界，也是隐私边界
3. **输出强校验**：`ref` 必须在当天纲要里存在，分数越界、kind 非法、重复 ref 一律丢。
   宁可退回规则分，也不接受模型编造的证据。

模型来源：`scoringModel`（`provider/model`，写死）> `followModel` 时取当前选中模型。

### 新增实体图

- `lib/entities.js`：**按天存快照再整体合并**，同一天收口两次不会把权重加两遍（幂等）
- 边只做 `cooccur`（同一轮共现）；因果 / 取代留给事实层（P5），硬抽一半是错的
- 实体带 `kind`：`llm`（模型给的专有名词）/ `file`（文件基名兜底）
- 产物：`data/graph/days/<day>.json` 快照 + `entities.json` + `edges.jsonl`
- `neighborsOf()` 已备好，P3 的关联召回直接调

### 实测（规则档，真实数据）

9 实体 / 18 边，实体是 `p1-pipeline.test.mjs`、`doctor.js`、`index.js` 这类文件名——
**规则档的图本质是「文件共变图」**，有用但要认清它是什么；LLM 档才会长出
`dsh-chronicle`、`OpenViking`、`柜门原型` 这种真正的专有名词。已用 `kind` 字段区分。

### 测试

35 条全绿（新增：prompt 结构、围栏容错解析、编造 ref 丢弃、坏枚举与越界丢弃、
一天一次调用、无模型降级、抛错降级、共现建边、文件兜底、合并幂等、LLM 档端到端写文件）。

## 0.2.5 — 2026-11-09

第四轮验证：**数据本身是干净的**（无重复键、无思考污染），但读出来的东西不能看。

### ① `chronicle_doctor` 的「占位轮」指标算错

判断写的是 `!turn.user`，而 `buildTurns()` 返回的是**已压缩的纲要**（字段叫 `userHead`），
于是每一轮都被算成"无用户输入"——实测 3 轮全报成占位轮，看着像采集坏了。
改成 `!turn.userHead`。这是展示层 bug，不影响落盘数据。

### ② 日报读起来像废话：「★3 已经重启」

用户只说「已经重启」时，标题和结论都照抄这四个字。修法：
- **标题回退**：用户话太短或无信息（`已经/好的/继续/重启/ok…`）时，改用这一轮实际动了什么 ——
  改过的文件名（`改 doctor.js`）> 主力工具名 > 助手首句
- **结论回退**：同样条件下取助手那句的首句
- **结论去 markdown**：`sanitizeText()` 先剥代码块 / 行内代码 / 加粗 / 链接，
  否则会把整段带 ``` 的回复塞进一行
- **同名去重**：同一天出现同名标题时追加时间戳（`改 doctor.js（20:29）`），
  否则连续几轮改同一个文件会产出三条一模一样的标题

### 第一份真实产物

`~/dsh-chronicle-vault/chronicle/2026-W46.md` 已生成并 `git commit`（只本地）。

### 测试

24 条全绿（新增：短话标题回退、结论回退、同名去重、体检占位轮）。

## 0.2.3 — 2026-11-09

第三轮现场验证：思考污染已消失（新行干净），但**重复行还在**——根因查清了。

### 根因：并发 flush

落盘有四个触发点（启动、`session/flush`、定时器、攒够 20 条），它们都能同时调 `flushNow()`。
两次 flush 会在 `pending.delete(day)` 之前**各自读到同一批行**，于是同一批被写两遍。
跨进程去重（0.2.2 加的 `loadSeen`）挡不住这个——它挡的是"上一次进程写过"，挡不住"这一瞬间两个 flush"。

修法：`lib/serialize.js` 的 `createSerializer()`，所有 flush 排成一条 promise 队列，
任何时刻只有一个在跑；任务抛错不卡死队列。

### 新增 `chronicle_doctor`（体检工具）

连续三个缺陷都是"装上跑一遍才现形"，与其每次人工 grep，不如让工具自己报：
行数 / 唯一键 / 重复键 / 坏行 / 类型分布 / 轮次 / 思考污染痕迹 / 周文件是否已生成。
只读，不改任何文件。以后日志"看着有但感觉不对"，先跑它。

### 测试

23 条全绿（新增：串行化不重叠、抛错不卡队列、体检能报重复与污染）。

### 数据清理

`events/2026-11-09.jsonl` 再次清洗：保留 67 条，丢弃 2 条重复 + 3 条思考污染，
备份 `2026-11-09.jsonl.bak2`。

## 0.2.2 — 2026-11-09

装好后真跑起来，从**真实事件**里抓到两个采集侧缺陷（单测造不出来，只有真数据才有）。

### ① 思考块被当成正文写进来了

宿主的 `assistant/message` 里除正文外还有 `type: 'reasoning'` 的思考块，
而 `blocksText()` 把所有带 `text` 的块都取了 ⇒ 模型的整段内心独白被当成
「那天做了什么」落盘，还会污染打分（`assistantHead`）。

修法：只认 `type === 'text'`；`reasoning` / `tool-call` / `image` / `file` 一律跳过。
只有思考块的一轮整条丢弃。

### ② 宿主重启后事件重放 → 写出重复行

去重键 `sid#seq` 只在内存 Set 里，进程一换就清空，于是同一行被写第二遍
（实测：`2026-11-09.jsonl` 里前两行完全相同）。

修法：缓冲第一次写某天之前，先从磁盘把已有的 `sid#seq` 读进来（`loadSeen`），
落盘前再过滤一遍。跨进程去重由单测覆盖（两个独立缓冲写同一天）。

### 数据清理

`events/2026-11-09.jsonl` 已清洗：保留 24 条，丢弃 1 条重复 + 7 条思考污染，
原件备份为 `2026-11-09.jsonl.bak-20261109`。

### 测试

20 条全绿（新增：思考块排除、只有思考块整条丢弃、跨进程去重）。

## 0.2.1 — 2026-11-09

修一个**现场装配后才发现**的加载失败：重启后 `chronicle_ping` 报 `unknown tool`。

### 根因

P1 里用了 `ctx.timer.interval(...)`，但 `inject` 只声明了 `['tools']`。
cordis 不提供未 inject 的服务 ⇒ `ctx.timer` 是 `undefined` ⇒ `apply()` 抛 `TypeError` ⇒
**整个插件实例创建失败**，两个工具一个都没注册。
P0 只通过 `ctx.get()` 取服务，所以没暴露。

配置项仍在（`Config.listConfigs` 显示 `status: schema`），这正是它难查的地方：
插件"看起来装着"，只是工具全没了。

### 修复

- 定时器改走可选服务 `optionalService(ctx, 'timer')`：拿不到就退化为「只在启动时跑一次 tick」，
  插件永远能加载；`inject` 保持最小（只有 `tools`）
- 新增回归测试：提供一个**没有 timer** 的 ctx，`apply` 必须不抛错且两个工具照常注册
- 顺带修测试的 Windows 临时目录清理竞态（启动流程异步未收尾 → `ENOTEMPTY`）

### 教训

服务访问一律走 `ctx.get()` + 判空，或把服务写进 `inject`。
「inject 里有」和「代码里直接用」必须一致，否则失败形态是**静默的**：工具表里少几行，不报错。

## 0.2.0 — 2026-11-09

P1：采集 → 纲要 → 规则打分 → 收口成周文件。16 条测试全绿。

### 新增

- **采集**：订阅 `session/event`（`user/message` / `assistant/message` / `tool/call` / `tool/result`），
  插件注入消息与 subagent 会话默认丢弃；工具结果正文一律不存
- **脱敏前置**：11 类规则（openai-key / volc-ak / github / aws / bearer / jwt / 私钥块 /
  凭据对 / 手机 / 身份证 / 邮箱），写入磁盘前完成；`ak-`、`sk-` 带左边界，不吃 `task-`、`disk-`
- **纲要**：纯本地压成轮次（用户 200 字 + 工具名 + 写过的路径 + 失败数），**进模型的只有纲要**
- **B 档规则打分**：importance 1–5 + kind（decision/pitfall/delivery/research/chore），带 `basis` 供复核
- **收口**：写 `chronicle/YYYY-Www.md`（按周），frontmatter 无漂移字段，重复收口逐字节相同
- **补偿**：启动与每 tick 扫「该收口但没收口」的天，最多回补 7 天
- **工具**：`chronicle_ping`（自检）、`chronicle_close`（手动收口 / `dryRun` 预览）
- **测试**：`node --test tests/` 16 条，含脱敏回归、幂等、空日不生成、事件归类

### 已修的实测缺陷

- `★` 渲染把「等级 5」印成 5 颗星（`★★★★★`），改为 `★5`
- 决策词表里放了单字「选」，把「有没有插件…候选矩阵」这类纯提问误判成决策（★3）——
  词表已收紧为多字词组，并加了回归测试

### 已知约束

- 宿主代码改动需**重启 DSH** 才生效（本插件是 Host 半边）
- `gitCommit` 在 vault 不是 git 仓库时会自动 `git init` 一次；只 commit，**绝不 push**
- `weekFile: false`（按天落文件）在渲染层尚未分支，当前一律按周

## 0.1.0 — 2026-11-09

P0 骨架：可安装、可自检、4 条冒烟测试全绿。

### 新增

- `chronicle_ping` 工具（阶段 / 版本 / 数据目录 / 产物目录 / 宿主服务就绪探测）
- Config v1，18 个键；默认值即 2026-11-09 定稿的六条决议
  （独立 vault、23:50 收口、跟随当前模型、`gitCommit` 开、`entityRule=on-hit`、`panel` 开）
- 数据目录与产物目录分离解析：`dataDir` 跟随 `DSH_HOME`，`vaultDir` 独立
- `tests/p0-smoke.test.mjs`：导出齐全 / 18 键默认值 / 工具注册与 execute / 可选服务缺失不抛错

### 已知约束（装之前必须知道）

**peer 解析在 `file:` / link 安装下会失败。** schemastery 是宿主 peer：
npm 装进 profile 时 Node 从 `profile/node_modules` 解析得到；但 `dsh plugin add <本地路径>`
之后 Node 从仓库真实路径向上找，实测报

```
ERR_MODULE_NOT_FOUND: Cannot find package '@deepseek-ai/schemastery'
  imported from ...\dsh-chronicle\index.js
```

两条应对，都已落地：
1. `index.js` 改为**容错动态导入**——拿不到 schema 就不声明 `Config`，插件照常加载、工具照常可用，只是没有设置页。绝不让一个 peer 把插件拖死。
2. `devDependencies` 里放 `@deepseek-ai/schemastery`，本机仓库内 `pnpm install` 一次即让设置页生效（本仓库已装，28 键实测通过）。

**peer 版本已校正**：初版误写 `^0.1.0-rc.3`，宿主实际是 `3.18.5`，已改为 `^3.18.2`（与 `dsh-pet` 家族一致）。

### 未实现（按规划分期）

事件采集（P1）、LLM 打分与建图（P2）、检索与召回（P3）、Web 面板（P4）、事实层（P5）。
