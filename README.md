<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)"
            srcset="https://raw.githubusercontent.com/zuoyunlai/dsh-chronicle/main/docs/brand/banner-dark.png">
    <source media="(prefers-color-scheme: light)"
            srcset="https://raw.githubusercontent.com/zuoyunlai/dsh-chronicle/main/docs/brand/banner-light.png">
    <img src="https://raw.githubusercontent.com/zuoyunlai/dsh-chronicle/main/docs/brand/banner-dark.png"
         alt="dsh-chronicle · 起居注" width="720">
  </picture>
</p>

# 起居注 · dsh-chronicle

**中文** · [English](README.en.md)

每天把你用 DeepSeek Harness 做的事，按重要性收口成一份**可审的决策台账 + Markdown 编年史**：跨会话、带证据、可回溯、可带走。

> **它是什么**：一份替你回答「三个月后还能查出那天为什么那么定」的账本，外加每周一段能直接贴出去的话。
> **它不是什么**：不是语义记忆系统，不做向量检索，不替你「记住偏好」——那是 mnemon / OpenViking 的地盘。

产物是一个独立的 Obsidian vault，**零第三方依赖**——`dependencies` 为空，只声明宿主自带的 `@deepseek-ai/*`。

> **状态：v2.6.5**（定位：可审的决策台账 + 编年史）
> 采集 → 回捞 → 纲要 → 规则/LLM 打分 → **日结 + 七块** → 周文件 → 按天时间轴 → 实体图与实体页 → 事实库 → 跨天线索 → 规则导出 → 右侧栏面板。
> 262 条测试（`npm test`）全绿。

---

## 它解决什么

- **「那天为什么那么定」查不出来**：对话翻不回去，提交记录只说改了什么、不说为什么。
- **写入式记忆没有证据链**：它只存结论，不存「哪天、哪次对话、哪一轮」得出的；审计需要后者。
- **日报工具只有流水账**：不排序、不带证据、不可回溯、导不出去。

## 它明确不做

- 不做向量语义检索、不做全量历史回填
- 不替代实时工作记忆（mnemon / OpenViking 的地盘）
- 不 push 任何代码；`gitCommit` 只做本地提交
- **不做「会自己学你」的记忆**：本插件不假设自己比你的笔记更懂你

---

## 三层结构

| 层 | 目录 | 内容 |
|---|---|---|
| **编年体** | `chronicle/2026-W46.md` | 按周一个文件。每天一块：**日结 + 项目进展 / 结论与决策 / 约定与口径 / 坑与根因 / 被否方案 / 未答问题 / 其余进展**，外加一行**文件改动**（标题为「改 X」的条目按文件聚合、证据 ref 全量保留，规则档周可省约 19% 体积） |
| **纪传体**（已冻结） | `entities/`、`graph/` | 实体页与共现图。面板「图谱」保留只读可视化，**不再新投资**——实测 28 个实体页里 20 个是源码文件名，信息增益低于维护成本 |
| **纪事本末体** | `facts/`、`MEMORY.md` | **不随日期过期**的原子结论：决策 / 约定 / 坑 / 被否方案 / 未答问题。`MEMORY.md` 是索引：只列**晋升**过的条目（有判别信号 / 重评条件 / 复现过，或属约定·坑·被否·疑问），其余折叠进文末「流水」，先读它再决定打开哪一篇 |

### 事实层的两个分区

事实分 `scope: general`（你的工作知识）与 `scope: tool-self`（记录工具自身的开发史）。

- `general` 进 `MEMORY.md` 主索引，也进规则导出
- `tool-self` 单独一节，**不进规则导出**

这样「工具开发笔记」和「工作记忆」可以共存而互不污染。

---

## 安装

**装法：在 DSH 的「设置 → 插件」里搜索 `dsh-chronicle` 安装。** 插件管理会同时做三件事：
装依赖、加进 `dsh.profile.bundles`、应用包内的 `cordis.patch.yml`。

命令行等价物：

```bash
dsh plugin --profile <你的 profile> add dsh-chronicle
```

⚠️ **`dsh plugin ... add` 只是转发给 pnpm，它只装包、不启用。**
装完必须再去「设置 → 插件」把这个插件**打开**，否则 `chronicle_*` 工具不会出现
（表现为「装着但工具全消失」）。

装完重启该 profile 的进程。然后在会话里问一句「chronicle 装好了吗」，
模型会调 `chronicle_ping` 自检，输出里能看到版本、数据目录、产物目录与宿主服务就绪情况。

---

## 工具（11 个）

| 工具 | 用途 |
|---|---|
| `chronicle_ping` | 自检：版本、目录、配置、服务就绪、回捞进度 |
| `chronicle_close` | 立刻收口某天（`scoring` 可单次覆盖 rule/llm，`dryRun` 只预览） |
| `chronicle_doctor` | 日志体检：行数、重复键、坏行、思考污染、丢弃计数 |
| `chronicle_today` | 取某天的记录，按重要度降序 |
| `chronicle_search` | 跨天检索（实体名精确 + IDF 词频 + 单位字回退；图 2 跳与半衰期已砍） |
| `chronicle_related` | 给一个实体，返回图邻居与相关记录 |
| `chronicle_facts` | 事实库列举（可按 kind / project / q / scope 过滤） |
| `chronicle_why` | **取证**：给一个决定或某一天，返回结论/为什么/判别信号 + 证据轮次与该轮之后的工具调用（证据能否回源一并报出） |
| `chronicle_review` | 该复核的旧结论（单次得出且久未复现，或带重评条件） |
| `chronicle_export_rules` | 导出可粘进 `AGENTS.md` 的规则段（带 begin/end 标记），并报「相对上次 +N/−M」 |
| `chronicle_capsule` | 时间胶囊：给未来的自己留一句话 |

## 面板

右侧栏「起居注」六个视图：**近期 / 检索 / 关联 / 事实 / 线索 / 图谱**。

- **近期**是按天的**时间轴**：每天一块 = 日期 + 星期 + 条数 → 当天日结 → 按板块分组的条目。
  缺日结时会提示怎么产出，不留白。
- **图谱**是零依赖的力导向图（滚轮缩放、拖背景平移、拖节点、双击复位），
  点绿点进事实库、点褐/黄点进检索。

---

## 独立 CLI（不依赖 DSH 宿主）

```bash
# 把 Claude Code 的会话导成事件行（同一会话重复导入按 sid#seq 去重）
dsh-chronicle import claude-code ~/.claude/projects/<project>/<session>.jsonl \
  --data ~/.dsh/dsh-chronicle

# 收口某一天，产出周文件与台账（不需要宿主）
dsh-chronicle close 2026-11-20 --data ~/.dsh/dsh-chronicle --vault ~/dsh-chronicle-vault
```

采集是唯一与宿主耦合的点（`session/event` 订阅 + 回捞）；「事件 JSONL → 收口 → 台账」这一段
与 harness 无关。其他 harness 只要能按 `{sid, seq, ts, kind, text, ws}` 写出事件行，
就能复用同一套收口与台账。当前内置适配器：Claude Code（`lib/adapters/claude-code.mjs`）。

## 数据放哪

| 目录 | 内容 | 删了会怎样 |
|---|---|---|
| `~/.dsh/dsh-chronicle/`（可配） | 原始事件 JSONL、状态、纲要缓存 | **不可重建** |
| `~/dsh-chronicle-vault/`（可配） | 周文件 Markdown、实体页、事实页、规则导出 | **可重跑**，Obsidian 直接打开这一层 |

两者刻意分开：库可以随手删，数据不行。

---

## 权限（它能做什么 / 不能做什么）

插件在 `package.json` 的 `dsh.capabilities` 里声明了它用到的宿主面：

| 能力 | 用在哪 |
|---|---|
| `tools:register` | 注册 11 个 `chronicle_*` 工具 |
| `sessions:read` | 后台回捞读历史会话（只读，不改写任何会话） |
| `system-prompt:write` | 往系统提示里追加**一行**摘要（见下方披露） |
| `fs:read` | 读自己的数据目录 |
| `network:egress` | 面板客户端 `fetch` 同源的 `/chronicle/api/*`（同源、只读；DSH 0.2.2-rc.2 起由宿主默认强制鉴权，未登录直连返回 401，插件回环守卫仅作纵深防御） |

`dsh.labels` 标了 `prompt-modification`——因为确实会动系统提示。

### 它不做的事（`dsh.commitments` 里逐条声明）

- **不上传会话**：事件只写本机 `events/*.jsonl`。唯一例外是 `scoring: llm`（默认关）——
  它把当天**纲要**（每轮用户 ≤160 字 / 助手 ≤100 字）交给宿主 `llm` 服务做一次打分，
  provider 跟随你当前选择的模型，插件不写死任何地址；详见 `dsh.disclosure.llmEgress`
- **不经过第三方中转**：没有第三方端点（`disclosure.endpoints` 为空数组）
- **不读凭据**：从不碰 `ctx.credentials`
- **不静默改改写提示**：只追加一个登记过的 context 块，见下方披露
- **不注册 LLM adapter / webhook**，**不接管** shell / credentials / sandbox 这些安全缝
- **不硬编码沙箱绕过**

### 往你的提示里注入了什么（`dsh.disclosure.systemPrompt`）

常驻**一行**，不超过 `injectBudget` 字符（默认 140）：

```
[chronicle] 今天 12 条 · 一条约定与一个待避的坑
```

优先取「与最近在做的事同项目」的一条约定/决策 + 一个该避的坑；没有可用事实时退回当天条目数。
当天没有记录时**整行不出现**。关掉：配置里 `injectLine: false`。

### 数据保留（`dsh.disclosure.retention`）

全部留在本机，插件不自动上传。`keepDays=0`（默认）时**也不自动删除**，清理要你自己动手；
把它设成正整数才会按天清理 `events/`（`facts/` 与产物永不自动删）；`capsules/` 的时间胶囊同样**永不自动删除**——它们是留给未来自己的话，按天清理是反的，要删请手动删。

---

## 配置

20 项，在「设置 → 插件 → 起居注」里改。常用的：

| 键 | 默认 | 说明 |
|---|---|---|
| `vaultDir` | `~/dsh-chronicle-vault` | 产物目录，Obsidian 直接打开这层 |
| `dataDir` | `$DSH_HOME/dsh-chronicle` | 私有数据；留空即默认 |
| `tickMinutes` | `5` | 轮询间隔。只判断「该不该收口」 |
| `importanceFloor` | `3` | 低于这个星级折叠进附录 |
| `scoring` | `llm` | 每天一次调用把规则筛出的候选整理成一天（有日结与判别信号）；失败自动退回 `rule`；`rule` 零成本但没有日结 |
| `gitCommit` | `true` | 收口后对 vault 做本地 commit（**只 commit 不 push**） |
| `injectLine` | `true` | 是否注入那一行摘要 |
| `injectBudget` | `140` | 注入行的**字符**上限（含 `[chronicle]` 前缀） |
| `injectTtlDays` | `30` | 只注入「最近 N 天还出现过」的事实（复现过的按最后一次复现续期）；`0` = 不限 |
| `llmTimeout` | `120` | LLM 打分超时（秒）；超时退回规则分，不会卡住收口 |
| `redact` | `true` | 落盘前脱敏凭据 |
| `maxEventsPerDay` | `5000` | 单日事件上限，超出会计数并报出 |
| `entityRule` | `off` | 实体页门槛，默认冻结；`on-hit` / `score` / `always` 可恢复 |
| `entityMinScore` | `4` | `entityRule=score` 时的门槛（实现按共现度数，不是星级） |
| `panel` | `true` | 是否注册面板路由；`false` 时面板会显示「已在设置中关闭」 |
| `uiLocale` | `auto` | 面板语言：`auto` / `zh` / `en` |
| `weekFile` | `true` | 按周一个文件；关掉退回按天（一年 365 个文件会拖垮 Obsidian） |
| `includeSubagent` | `false` | 是否收录子代理会话 |
| `panelGuard` | `loopback` | 面板路由只接受回环 peer + 回环 Host 的 GET。DSH 0.2.2-rc.2 起宿主对 `webServer.register` 的路由默认 `auth:'required'`，未带登录凭据直连返回 401（面板在 Web 登录态与 Desktop 会话内正常）；`off` 只关闭插件自己的回环守卫，关不掉宿主鉴权，仅在局域网访问且知情时用 |
| `keepDays` | `0` | `>0` 时自动清理这么久之前的 `events/*.jsonl`（0 = 永不清理） |

完整清单见 `chronicle_ping` 输出或设置页。

---

## 升级与卸载

**升级**（在 DSH 的「设置 → 插件」里点更新，或命令行）：

```bash
dsh plugin --profile <profile> add dsh-chronicle@latest
```

升级**不动你的数据**：`dataDir` 与 `vaultDir` 都在插件目录之外，换版本不影响。
装完重启该 profile 的进程。

**卸载**：

```bash
dsh plugin --profile <profile> remove dsh-chronicle
```

卸载**不会**删你的数据与产物。要彻底清掉，手动删这两个目录：

```bash
rm -rf ~/.dsh/dsh-chronicle ~/dsh-chronicle-vault
```

> 卸载前建议先跑一次 `chronicle_ping` 确认数据目录在哪——`dataDir` 可能被改过。

---

## 常见问题

**工具全消失，但设置页里还看得到插件**
最常见的原因是「装了但没启用」。`dsh plugin ... add` 只把包装进 profile，
不会加进 `dsh.profile.bundles`。去「设置 → 插件」把它打开，再重启进程。

**面板空白 / 404**
先跑 `chronicle_ping` 看「面板 API 已注册 N 条」。0 条说明路由没注册上，
重启一次；仍然 0 条就把 `chronicle_ping` 的输出发出来。

**日结是空的**
默认档位 `scoring: 'rule'` **不产日结**（不调模型，只做机械打分）。
要日结就把它改成 `llm`，或收口时指定：`chronicle_close { "day": "2026-11-09", "scoring": "llm" }`。

**今天怎么还没有记录**
收口在**跨过午夜后**收「上一个自然日」，不收今天——因为只有过了 00:00，
「这一天过完了吗」才有确定答案。今天的数据在 `chronicle_ping` 的「今日 N 条」里看得到。

**电脑关着，那天的日结会丢吗**
不会。下次启动第一件事就是补收，与关了几小时无关。一次最多补 30 天；
更早的会在 `chronicle_ping` 的 `catchUpDropped` 里列出来。

**事件被丢了（`dropped` 不为 0）**
单日超过 `maxEventsPerDay`（默认 5000）。调大它，或看 `chronicle_doctor` 的分布确认是不是异常。

**收了口但某个会话没进**
那个会话的正文可能超时被跳过了。`chronicle_doctor` 会报；也可以等后台回捞补，
补完后若事件文件变了，下次 tick 会自动重收，并在 ping 的 `revisited` 里列出。

---

## 已知边界

- **两个能力是动态获取的**：`system-prompt:write` 与 `sessions:read` 通过
  `ctx.inject([...], injected => injected.get(...))` 拿服务，不是直接写 `ctx.systemPrompt.x()`，
  所以 DSH 静态扫描器看不到触发点（官方检查报 C-11.5「declared but not observed」）。
  声明是准确的，代码里确实在用；这是扫描器的静态边界，不是多声明。

- **事件上限**：单日 5000 条（可配）。超出会计数并在 `chronicle_doctor` 报出。
- **收口时机**：**跨过午夜后收「上一个自然日」**，不收当天——收口的本质是问「这一天过完了吗」，
  只有过了 00:00 才有确定答案。电脑关着不会丢数据：下次启动第一件事就是补收。
  一次最多补 30 天，更早的会在 `chronicle_ping` 的 `catchUpDropped` 里报出来。
- **重收**：某天已收口后，若后台回捞又补进了那天的旧会话，事件文件会更新，
  下次 tick 自动重收，并在 ping 的 `revisited` 里列出。
- **规则导出**：按 `project` 分节（通用条目排最前），可用 `project` 参数只导出某个项目的规则。
- **命中计数**：`hits` 来自两处——`chronicle_search` 的检索命中，以及**注入行被送进上下文的次数**
  （按 tick 窗口去重后落盘）。面板检索仍不记命中（只读面，GET 不带写盘副作用）。
- **只记失败的工具正文**：成功的工具结果不写事件行（实测 5,993 条里没有一条被产物引用）；
  失败的连正文一起留（截断 400 字），`chronicle_doctor` 会直接报「那天为什么失败」。
- **跨宿主版本**：支持 0.2.2 线与 0.3 线——`engines.dsh` / `peerDependencies["@deepseek-ai/dsh"]` 为 `>=0.2.2-0 <0.4.0-0`，
  `@deepseek-ai/dsh-client-ui-sidebar-right` 为 `^0.2.1-rc.1 || ^0.3.0-rc.2`，`react` peer 为 `^19.3.1`。
  2026-12-15 在 DSH `0.3.0-rc.2` 实测复核：bundle enabled 无 error、六服务就绪、10 条面板路由已注册、客户端槽位 active，
  并在此版本上完成 `2026-12-14` 的 LLM 收口（见 CHANGELOG 2.6.5）。注意宿主的版本判定带 `includePrerelease:true`：
  旧的 `<0.3.0` 会放行 `0.3.0-rc.*` 却拒绝 `0.3.0` 正式版，所以上界必须是 `<0.4.0-0`（或只跟 0.3 线的 `^0.3.0-rc.2`）。
  `plugin_doctor` 的 X1（peer 走廊）若仍报 FAIL，是它内置基线停在 `0.2.1-alpha.1` 的过期信息，不是真实宿主结论。
  `dsh.client.inject` 里的 `@deepseek-ai/dsh-client-ui-slots` 是宿主运行时提供的逻辑模块（不是 npm 包），
  `dsh-better-sidebar` / `dsh-rightbar-quicknav` 同样这么声明，**不要删**。

## 规划与决策

完整方案见 [`docs/PLAN.md`](docs/PLAN.md)；2026-11-10 的全量审计见 [`docs/AUDIT-2026-11-10.md`](docs/AUDIT-2026-11-10.md)（46 个问题与逐条修法）。

## 发版（Releasing）

### 日常发版：推 tag 即可

```bash
# 1) 改版本：package.json / index.js / client.js 的 VERSION / CHANGELOG / README 五处一致
# 2) 提交
git commit -am "rel: vX.Y.Z"
git push

# 3) 打 tag 并推 —— 这一步触发 CI 发布
git tag -a vX.Y.Z -m "vX.Y.Z" && git push origin vX.Y.Z
```

`publish.yml` 会：跑测试 → 探测 npm 上是否已有该版本（**有就跳过**，幂等）→ OIDC 发布 → 建 GitHub Release（附 tarball）。

认证走 **OIDC Trusted Publishing**，仓库里不存任何 npm token。

### 三个环境坑（本机实测）

**① 本机默认 registry 是 npmmirror 镜像，不能发布**

```
registry = https://registry.npmmirror.com
```

但 `package.json` 的 `publishConfig.registry` 已写死官方源，所以 `npm publish` 会**自动走 registry.npmjs.org**，
不需要手动加 `--registry`，也不会被镜像带偏。

**② npm 账号与 GitHub 账号不是同一个**

npm 是 `zhuoerbufan`，GitHub 是 `zuoyunlai`。配 Trusted Publisher 时填的是 **GitHub 的仓库信息**，
与 npm 用户名无关。

**③ 本机 `github.com:443` 不通，但 SSH（22）和 api.github.com 正常**

```bash
# 拉取/推送一律走 SSH
git remote set-url origin git@github.com:zuoyunlai/dsh-chronicle.git
```

`git push` 走 https 会 21 秒超时。

### 首次发布必须手动（npm 的已知限制）

npm **不支持为尚不存在的包预配置 Trusted Publisher**——配置入口在
`npmjs.com/package/<name>/settings`，包不存在就没有那个页面。
见 [npm/documentation#1926](https://github.com/npm/documentation/issues/1926)（open）与
[npm/cli#8544](https://github.com/npm/cli/issues/8544)（"first publish 不在 MVP 里"）。

```bash
npm login --registry=https://registry.npmjs.org/   # 浏览器流程
npm publish                                        # 会提示输入 2FA 验证码
```

首发完成后，到 https://www.npmjs.com/package/dsh-chronicle/settings → Trusted publishing 添加：

| 字段 | 值 |
|---|---|
| Provider | GitHub Actions |
| Organization or user | `zuoyunlai` |
| Repository | `dsh-chronicle` |
| Workflow filename | `publish.yml` |
| Environment | 留空 |

之后所有版本都可以只靠推 tag。

## License

MIT
