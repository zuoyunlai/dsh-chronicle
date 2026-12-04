# dsh-chronicle 竞品调研报告

访问日期统一为 **2026-12-04**（除非另注）。GitHub 星标/推送日期为当日经 GitHub REST API 实测；npm 下载量为 `api.npmjs.org` 近 30 日（2026-11-03 → 2026-12-02）实测。凡未查到者一律写「未查到」，不臆造。

数据口径声明：GitHub stars 与 npm downloads 为**实测**；融资额、估值、榜单分数为**第三方/官网宣称**，本文逐条标注来源性质。

---

## 0. 一句话定位

dsh-chronicle 站在一个**被竞品集体放弃的缝隙**里：A 类竞品（Mem0/Zep/Letta/Hindsight…）全部转向「给 agent 喂召回上下文」，B 类竞品全部转向「给工程师看 trace」，C 类竞品全部转向「记录发生过什么」——**没有一家在做「三个月后查不出那天为什么那么定」**。这既是机会也是风险：机会在于无人争夺，风险在于护城河薄（见 §7）。

---

## A 类：AI agent 记忆与台账

### A1. Mem0（mem0ai/mem0）

- **机制**：记忆抽取流水线，从对话中提取「事实」存入向量库，按 user_id/agent_id/run_id 分区。**v3（2026-04 合并 PR #4805，merge commit `a488e190`）重构**：抽取改为单次 LLM 调用的 **ADD-only**（不再有 UPDATE/DELETE 事件），检索改为**多信号混合**（语义向量 + BM25 关键词 + 实体匹配），**图记忆从 OSS 版整体移除**（`enable_graph`/`graph_store` 及 Neo4j/Memgraph/Kuzu/Apache AGE/Neptune 五个驱动，共约 4000 行代码删除），图记忆成为 Mem0 Platform 的付费常开能力。保鲜靠「新增事实并列存放、检索时排序当前项」。
- **与 dsh-chronicle 的关键差异**：Mem0 存的是**结论**（fact），不是**决策依据**；没有「当时的上下文/被否决的方案/推理链」；面向 RAG 召回而非可审阅台账；强依赖向量库 + LLM 抽取（对 dsh-chronicle 而言是第三方依赖 + 语义检索）。
- **成熟度（实测/官网宣称分列）**：
  - GitHub **70,029 stars**、8,346 forks、Apache-2.0、最后推送 **2026-11-27**（实测，2026-12-04）
  - npm `mem0ai` 近 30 日下载 **1,017,564**（实测）
  - 融资（**官网/第三方宣称**）：2025-10-28 宣布 Seed + Series A 合计 **$24M**，Seed 由 Kindred Ventures 领投、Series A 由 Basis Set Ventures 领投，Peak XV / GitHub Fund / YC 参投 — [mem0.ai/series-a](https://mem0.ai/series-a)、[TechCrunch](https://techcrunch.com/2025/10/28/mem0-raises-24m-from-yc-peak-xv-and-basis-set-to-build-the-memory-layer-for-ai-apps/)
  - 官方自述基准提升：LoCoMo 71.4 → 91.6、LongMemEval 67.8 → 93.4 — [docs.mem0.ai/migration/oss-v2-to-v3](https://docs.mem0.ai/migration/oss-v2-to-v3)（**官网宣称**，且见 §4 关于这些分数不可信的讨论）
- **最值得借鉴**：**ADD-only 抽取 + 检索期排序**。Mem0 v3 删掉 UPDATE/DELETE 是因为「让模型理解输入」比「让模型与旧状态做 diff」更准（官方原话）。dsh-chronicle 每日收口时同理应**只追加不原地改写**——决策被推翻时保留旧条目并标记 superseded，而不是覆盖。这是 dsh-chronicle 事实库「不随日期过期」语义的自然实现。
- **明确不该抄**：**把抽取交给 LLM + 向量库**。dsh-chronicle 的卖点是零第三方依赖 + 可审 + 可用 grep/文本工具查证。把「这算不算一条决策、为什么定这个」交给模型裁决，等于把最需要可审计性的环节变成黑箱。

### A2. Letta / MemGPT（letta-ai/letta → letta-ai/letta-code）

- **机制**：有状态 agent 框架，agent 拥有**可自改的记忆块（core blocks / self-editing memory）**，外加 recall history（对话摘要）与 archival storage（向量归档）。核心洞见来自 MemGPT 论文的分层记忆（core / recall / archival）与「虚拟上下文管理」——agent 自己决定何时换出/换入上下文。
- **与 dsh-chronicle 的关键差异**：Letta 的记忆是**为 agent 的上下文窗口服务的**（优化 token 效率），不是为人的回溯服务的；agent 可以改写自己的 core block（自反性），这与 dsh-chronicle「可审、不可静默改写」的定位相反。
- **成熟度**：
  - `letta-ai/letta` **25,641 stars**、Apache-2.0、最后推送 **2026-10-18**（实测）
  - `letta-ai/letta-code` **3,963 stars**、Apache-2.0、最后推送 **2026-12-04**（实测）——源码已迁至 letta-code，README 标注「letta (f.k.a. MemGPT) is actively developed」
  - PyPI `letta` 最新 **0.34.12**，发布 **2026-10-12**（实测）
  - 融资（**第三方**）：Seed **$10M**，2024-09 出隐身 — [PitchBook](https://pitchbook.com/profiles/company/673815-70)（部分信息为付费墙预览）、[TechCrunch 2024-09-23](https://techcrunch.com/2024/09/23/letta-one-of-uc-berkeleys-most-anticipated-ai-startups-has-just-come-out-of-stealth/)；此后轮次**未查到**
  - npm `letta` 近 30 日下载仅 **194**（实测）——npm 是边缘渠道，Python 才是主渠道
- **最值得借鉴**：**分层记忆**（core / 归档 / 摘要三档）。dsh-chronicle 的「原子事实库 vs 按周编年史」本质已经是分层，可以再加第三档：**短时工作记忆**（当周活跃事实）——但要注意 dsh-chronicle 已明确**不做实时工作记忆**（那是 mnemon/OpenViking 的地盘），所以只能借「分层」这个概念，不能借「实时注入」。
- **明确不该抄**：**agent 自己改写自己的记忆**。Letta 的 self-editing core block 是 agent 自主行为；dsh-chronicle 的价值恰恰在于「那段记忆是人/规则写的，不许 agent 偷偷改」。

### A3. Zep / Graphiti（getzep/graphiti）

- **机制**：**双时间（bi-temporal）知识图谱**。每条事实带 `valid_from` / `valid_until` 与 `source`；新事实与旧事实矛盾时**旧事实被打上结束日期而不是被删**——这正是 Zep 所说的 "end-date the superseded fact"。检索 = 语义 + BM25 + 图遍历。Zep 商业侧已从「记忆层」扩到 **Context Lake**（企业统一上下文图）与 **Agent Skills**（从 agent 自己的运行记录反推技能），带 ABAC 访问控制、留存策略、审计日志（每个请求与访问决策都记）。
- **与 dsh-chronicle 的关键差异**：Zep 是**企业 SaaS**（SOC 2 Type II / HIPAA BAA / BYOK / BYOC），面向跨系统（Slack/GDrive/Notion/Salesforce…）事实的治理与检索；dsh-chronicle 是**单用户本地 Markdown 台账**，面向「我自己三个月前的决策」。Zep 没有「按周一个文件的编年史」和「决策台账」概念；它的 graph 是事实图不是决策台账。
- **成熟度**：
  - `getzep/graphiti` **33,293 stars**、3,439 forks、Apache-2.0、最后推送 **2026-12-04**（实测）
  - PyPI `graphiti-core` **0.32.1**，发布 **2026-11-24**（实测）；第三方站点称 PyPI 周下载 ~222k（**第三方口径**：[anchorterminal](https://www.anchorterminal.com/tools/graphiti)）
  - Zep 为 YC 公司（**第三方/官网**）：[Y Combinator 公司页](https://www.ycombinator.com/companies/zep-ai)；**具体融资额未查到可核验的一手来源**（S&P Global Market Intelligence 2026-04 报告为其背书，见官网引用）
- **最值得借鉴**：**事实打结束日期而非删除**（end-dating supersession）。dsh-chronicle 的「决策」字段应有 `status: active / superseded` + `superseded_by` + 生效区间，这样「当时为什么那么定」和「后来改成了什么」能同时被查到。这是 dsh-chronicle 事实库最该补的一条。
- **明确不该抄**：**Zep 的「markdown 文件不 scale」结论**（见下文引文）。Zep 2026-12-02 博客明说 "Markdown files and search indexes hand agents documents instead of facts... A context graph gives agents facts, not documents"，并给出对照表说 markdown 在「知道什么仍然为真」这一栏不合格。对 dsh-chronicle 而言这是**直接威胁**，不是可借鉴项——但**威胁的是「拿 markdown 当 agent 记忆」这个用法，不是「拿 markdown 当人的审计台账」**。dsh-chronicle 应主动在文档里划清这条线：产物是给人审的台账，不是给 agent 召回的知识库。

### A4. LangMem（langchain-ai/langmem）

- **机制**：LangGraph 生态的库。**三种记忆类型**（semantic 事实 / episodic 经历 / procedural 行为规则）、**两种写入模式**（hot-path 工具：agent 主动调 `add`；background memory manager：后台异步抽取）、可选 prompt 优化。存储落在 LangGraph `BaseStore`（开发用 `InMemoryStore`，生产用 `AsyncPostgresStore`），按 namespace 隔离。LangMem **自己不留任何存储**——存储完全归 LangGraph。
- **与 dsh-chronicle 的关键差异**：LangMem 的 procedural memory（prompt 规则）最接近 dsh-chronicle 的「规则导出到 AGENTS.md」，但它是**给 agent 的运行时 prompt**，不是给人审的规则文件；且**强绑定 LangGraph**，对 DSH 不可用。
- **成熟度**：
  - GitHub **1,808 stars**、213 forks、MIT、最后推送 **2026-11-16**（实测）
  - PyPI 最新 **0.0.30**，发布 **2025-10-27**（**第三方口径**：[trailhq](https://trailhq.com/pages/best-memory-layer-for-ai-agents) 引用 PyPI）；npm `@langchain/langmem` 近 30 日下载 API 返回空（未查到）
- **最值得借鉴**：**hot-path 与 background 双写入通道**的分工思想。对 dsh-chronicle：hot-path = 每日收口时写入当天事实；background = 每周/每月把散落的日条目**提升**为长期事实（kind 升格：decision/convention/pitfall/rejected/question）。这正是 dsh-chronicle「事实库」与「周文件」两层之间的理想关系，比「每天重复扫描全文」更省。
- **明确不该抄**：**namespace + 向量 store 的存储模型**。dsh-chronicle 的产物要能被人用任意 Markdown 工具、Obsidian、grep 直接查，绑定任何存储抽象都是倒退。

### A5. Cognee（topoteretes/cognee）

- **机制**：**ECL 流水线**（Extract → Cognify → Load）：把散落数据（文档、数据库、对话）灌进**类型化知识图谱 + 向量 + 关系元数据**三层存储。后续由 **Memify pipeline** 做后处理保鲜：清理陈旧节点、加强相关实体间关联、按 recency/frequency 重加权事实——**目标是「不用重建就能让记忆持续变好」**。
- **与 dsh-chronicle 的关键差异**：Cognee 是「把任意数据变成知识图谱」的通用引擎，目标是图谱检索质量；dsh-chronicle 的图是**实体共现图**，服务于「这个决策跟哪些东西有关」，且产物必须是人可读 Markdown。图谱深度完全不可比。
- **成熟度**：
  - GitHub **33,829 stars**、3,598 forks、Apache-2.0、最后推送 **2026-12-03**（实测）
  - PyPI `cognee` **1.6.11**，发布 **2026-11-26**（实测）
  - 融资：**未查到**可核验的一手来源
  - 官方自评：Medium 上用 HotPotQA 做对比（**官网/自评**，非第三方）：[Cognee 对 Mem0/Zep/Graphiti 的评测](https://medium.com/@cognee/cognee-ai-memory-tools-evaluation-cognee-mem0-zep-graphiti-87425abecbb2)
- **最值得借鉴**：**Memify 的「重加权而不重建」**——即「保鲜」应该是**对已有事实的增量加权/再关联**，而不是重跑全量。dsh-chronicle 可以据此设计：事实库条目带 `hits`（被命中次数）+ `last_reinforced`，日收口时按命中/被引用情况**渐进升格**为「约定」或「坑」。
- **明确不该抄**：**用 LLM 做「清理陈旧节点 / 强化关联」**。这在图谱里是可接受的模糊操作；在 dsh-chronicle 的决策台账里，**「这条决策是不是过期了」必须由人显式裁决并留痕**，否则台账就退化成又一个不可信的记忆层。

### A6. OpenMemory（mem0ai/openmemory）

- **机制**：原为 Mem0 官方的**本地优先 MCP 记忆服务器**（Docker 化：API server + 向量库 + MCP server；工具为 `add_memories` / `search_memory` / `list_memories` / `delete_all_memories`），数据留在本机。
- **关键事实**：**该仓库已于 2026-07-29 被 Mem0 下线移除**，原目录已废弃，官方转向自托管 server 路线；`mem0ai/openmemory` 现在的仓库内容是另一个工具。第三方记录：[pryzm-memory「OpenMemory MCP removed: the alternatives in 2026」](https://pryzm-memory.com/en/blog/openmemory-alternative)（**第三方**）、[ContextBolt](https://contextbolt.com/blog/mem0-mcp)（**第三方**）；官方原始公告仍在：[mem0.ai/blog/introducing-openmemory-mcp](https://mem0.ai/blog/introducing-openmemory-mcp)
- **成熟度**：`mem0ai/openmemory` **110 stars**、最后推送 **2026-07-29**（实测，仓库已废弃）
- **最值得借鉴**：**本地优先 + 单一 MCP 出口**。dsh-chronicle 若要接入别的 agent，「一个 MCP server 暴露只读查询（查台账、查事实、查编年史）」比让每个客户端各接一套更现实——这也正好复用 MCP 生态（见 §6）。
- **明确不该抄**：**把「删掉整个记忆库」暴露成一个工具**（`delete_all_memories`）。dsh-chronicle 的产物是审计材料，删除应是文件级显式操作且有回收区，不是 agent 一个调用就能抹掉的东西。

### A7. Supermemory（supermemoryai/supermemory）

- **机制**：**通用记忆 API + 上下文引擎**，主打「一条 API 跨应用携带记忆」，带自研向量图引擎与深度用户画像，云端托管为主。
- **与 dsh-chronicle 的关键差异**：云托管、面向「用户画像/个性化」，无本地可审台账、无周编年史概念。
- **成熟度**：
  - GitHub **32,052 stars**、MIT、最后推送 **2026-12-03**（实测）
  - 融资（**第三方**）：种子轮 **~$3M**（Tracxn 口径，投资方含 Browder Capital）；另有报道其创始人 Dhravya Shah 为 19 岁创业、获 Google 高管背书 — [Yahoo Finance](https://finance.yahoo.com/news/19-old-nabs-backing-google-154513586.html)（**第三方**）
- **最值得借鉴**：**「跨应用携带同一份记忆」的 API 抽象**。dsh-chronicle 若做 MCP，最好有 `search(scope, query)` 这类统一入口而不是一堆工具名。
- **明确不该抄**：**深度用户画像**。dsh-chronicle 面向的是「工作决策」，画像化会把台账变成行为监控，性质完全不同。

### A8. claude-mem（thedotmack/claude-mem）

- **机制**：**本轮调研中与 dsh-chronicle 形态最接近的竞品**——「持久化上下文跨会话：捕获 agent 在会话中做的一切，用 AI 压缩，再把相关上下文注回未来会话」。跨 Claude Code / OpenClaw / Codex / Gemini / Hermes / Copilot / OpenCode 等 harness 工作。
- **与 dsh-chronicle 的关键差异**：核心是**注入式召回**（AI 压缩 + 上下文注入），目的是让 agent「记住并少问」；dsh-chronicle 核心是**可审阅的决策台账 + 编年史**，不做实时注入。且 claude-mem 是**跨 harness 的通用件**，其产品逻辑与 DSH 的会话/面板模型不绑定。
- **成熟度**：
  - GitHub **121,630 stars**、10,597 forks、Apache-2.0、创建 **2025-08-31**、最后推送 **2026-12-04**（实测）
  - npm `claude-mem` 近 30 日下载 **583,089**（实测）——约一年时间做到 12 万星 + 58 万月下载，是本轮调研中增长最快的一个
  - 注意 star 数与官方宣传口径差异极大（2025 年时官方口径约 46.1k stars，见 Augment 收录页），说明近一年爆发式增长
- **最值得借鉴**：**「压缩」这一步必须由 AI 做，而「原始记录」必须原样留存**。claude-mem 的做法是原始捕获 + AI 压缩摘要并存。dsh-chronicle 应坚持同样的双层：原始事件行（可 grep、可复核）+ 纲要（可读）。另外它的**跨 harness 适配清单**说明 dsh-chronicle 未来若要出圈也必须走「不绑死单一 harness」的路。
- **明确不该抄**：**把「相关上下文注回未来会话」作为主产品形态**。这正是 dsh-chronicle 声明不做的（实时工作记忆是 mnemon/OpenViking 的地盘）。抄了会正面撞上 mnemon，丢掉自己「台账而非记忆」的定位。

### A9. Memori（MemoriLabs/Memori）

- **机制**：**agent-native 记忆基础设施**，从 **agent 执行轨迹 + 对话**（工具调用、决策、工作流 trace）生成**结构化、持久、可查询的状态**。存储落在**标准 SQL / MongoDB**（不强制专有向量库），宣称相比向量检索省 97% token。**Memori Cloud** 于 2026-03-02 发布（SQL-native 托管层）。
- **与 dsh-chronicle 的关键差异**：Memori 明确**以「扁平 markdown 记忆」为反面教材**——其 npm 包描述原文：*"Memory is stored as flat markdown files / Context is lost due to compaction / Important decisions and constraints disappear / No relationships between facts"*，Memori 的定位就是替换它。这**正是 dsh-chronicle 的形态**。
- **成熟度**：
  - GitHub `MemoriLabs/Memori` **17,949 stars**、最后推送 **2026-10-03**（实测）
  - InfoQ 报道其 2025-12 扩展为覆盖 SQL 与 MongoDB 的完整记忆系统（**第三方**）：[InfoQ](https://www.infoq.com/news/2025/12/memori/)
  - 融资：**未查到**可核验的一手来源
- **最值得借鉴**：**从 agent 执行轨迹（而非仅对话文本）生成记忆**。Memori 抓的是 tool call / decision / trace。dsh-chronicle 的采集面若只取对话文本会漏掉真正的决策证据（改了什么文件、跑了什么命令、验证结果）。这条应直接落到 dsh-chronicle 的采集器设计上。
- **明确不该抄**：**把记忆藏进 SQL 专有 schema**。Memori 的结构化存储不可 Obsidian 直接打开、不可 grep、不可用任意 Markdown 工具处理——这与 dsh-chronicle「Obsidian 可打开的独立 vault」是硬冲突。

### A10. A-MEM（WujiangXu/A-mem，NeurIPS 2025）

- **机制**：**Zettelkasten（卡片盒）方法**做 agentic memory。不依赖预定义的静态记忆操作，让 agent **动态组织记忆**：生成带结构化属性的笔记（标题/标签/摘要）、智能索引与链接、形成互连知识网络、**持续演化与精炼**旧记忆——新信息会**修改**旧记忆并沿链接传播。
- **与 dsh-chronicle 的关键差异**：A-MEM 的核心是**链接与涌现结构**（面向召回）；dsh-chronicle 的核心是**分类 + 状态 + 可审**（决策/约定/坑/被否方案/未答问题各有其 kind 与 status）。A-MEM 不保证「三个月后查得出那天为什么那么定」——它保证的是「能找到相关卡片」。
- **成熟度**：
  - GitHub **1,236 stars**、124 forks、MIT、最后推送 **2025-12-12**（实测）——**近一年无更新**，是本组中最低的
  - 论文：arXiv **2502.12110**（2025-02-17），NeurIPS 2025 接收（**官网/学术**）：[arXiv](https://arxiv.org/abs/2502.12110)、[NeurIPS proceedings](https://proceedings.neurips.cc/paper_files/paper/2025/hash/19909c36f51abc4856b4560aff3d36d6-Abstract-Conference.html)；引用数约 956（**第三方**：Semantic Scholar / Scholay 口径）
- **最值得借鉴**：**每条笔记带结构化元数据**（标题/标签/摘要/属性），而不只是一段文字。这与 dsh-chronicle 的「原子事实库」字段设计（kind/status/日期/实体）天然一致，可作为字段完备性的对标。
- **明确不该抄**：**「记忆演化会沿链接传播修改」**（批评文章原话：*"a bad link today means a bad update tomorrow means more bad links next week"*）。对审计台账而言，**一个错误结论污染下游多个条目是不可接受的**。dsh-chronicle 的事实必须是**独立可核验**的单元，关联只作导航，不作依赖。

### A11. Hindsight（hindsightai/hindsight）— 补充发现，本组增速最猛

- **机制**：**retain / recall / reflect** 三个操作，路由到不同的逻辑网络；目标从「回忆对话历史」转向「**从经验中学习、形成心智模型**」。2026-12-01 起 Vectorize 更名 Hindsight AI，仓库从 `vectorize-io` 迁到 `hindsightai`。
- **成熟度**：
  - GitHub `hindsightai/hindsight` **64,670 stars**、7,439 forks、MIT、创建 **2025-10-30**、最后推送 **2026-12-03**（实测）——**约 13 个月 6.4 万星**，是本次调研中增长曲线最陡的开源记忆项目
  - 曾获 GitHub "Repository of the Day"（**第三方**：[explainx.ai](https://explainx.ai/blog/hindsight-agent-memory-system-vectorize-2026)）
  - npm/PyPI 包名未随改名而变（**第三方**：[ai-tldr.dev](https://ai-tldr.dev/tools/hindsight)）
- **与 dsh-chronicle 的关键差异**：reflect 机制 = **模型自动归纳心智模型**，与 dsh-chronicle 的「人工/规则裁决并留痕」方向相反。
- **最值得借鉴**：**reflect 的产物应当可被人工审阅与驳回**。Hindsight 的 reflect 若配一个「人可确认/否决」的入口，就比 dsh-chronicle 现在的纯规则抽取更灵活——而 dsh-chronicle 的台账结构天然承载这种「机器提议 + 人裁定」的工作流。
- **明确不该抄**：**让模型自行决定什么值得记住**（自动归纳心智模型）。这会引入「静默写入」，与 dsh-chronicle 的可审性根本冲突。

### A12. 文件式约定：AGENTS.md / Cursor Rules / Copilot custom instructions / Devin Knowledge / Continue memory

这一类**不是记忆系统，是「把不变量写进文件，让 agent 每轮读」**，与 dsh-chronicle 的「事实库 + 规则导出」最直接可比。

- **AGENTS.md**：OpenAI 为 Codex 于 2025-08 发布，2025-12-09 捐给 Linux Foundation 下的 **Agentic AI Foundation (AAIF)**，与 Anthropic 的 MCP 一同成为标准 — [OpenAI 官方公告](https://openai.com/index/agentic-ai-foundation/)（**官网**）；[Technical Charter PDF](https://raw.githubusercontent.com/agentsmd/agents.md/main/Technical_Charter.pdf)（2025-12-08 采纳，**官网**）
  - 仓库 `agentsmd/agents.md` **25,842 stars**、最后推送 **2026-09-10**（实测）
  - 官网称被 **60k+ 开源项目**采用，兼容 20+ 工具 — [agents.md](https://agents.md/)（**官网宣称**，附 GitHub code search 链接）；2025-08 时 InfoQ 报道为 20,000+ 仓库（**第三方**：[InfoQ](https://www.infoq.com/news/2025/08/agents-md/)）→ 一年内 3 倍
  - 规范要点（**官网**）：纯 Markdown，**无必填字段、无 schema**；**离被编辑文件最近的 AGENTS.md 优先**；显式用户 prompt 覆盖一切；monorepo 可嵌套（OpenAI 自家仓库有 88 个 AGENTS.md）
- **Cursor Rules**：`.cursor/rules` 下 `.mdc` 文件，四类规则（Project / User / Command / AGENTS.md）— [cursor.com/docs/rules](https://cursor.com/docs/rules)（**官网**）
- **GitHub Copilot custom instructions**：`.github/copilot-instructions.md` 等仓库级/组织级/个人级指令文件
- **Devin Knowledge**：**共享的 triggers/procedures/constraints 库**，可在会话间自动召回，可**按 repo 范围 pin**（不 pin / 单 repo / 全 repo），Cognition 官方明确建议「大多数最佳实践、风格指南、项目特定指令应通过 Knowledge 共享」— [Cognition 2024-09 产品更新](https://cognition.com/blog/sept-24-product-update)（**官网**）
- **Continue memory**：`.continue` 目录 + rules
- **Cline / Roo Code Memory Bank**：**不是内建存储**，而是放在 rules 文件里的一套指令（`.clinerules/memory-bank.md`），指示 agent **每个任务开始时读取 `memory-bank/` 目录下的全部 Markdown 文件**，由人手写更新 — [agentcontextmanagement.com](https://agentcontextmanagement.com/agents/cline-memory-bank)（**第三方**）
- **与 dsh-chronicle 的关键差异**：这些文件的语义是**「不变的约定」**（怎么装依赖、怎么跑测试、代码风格），**不是「决策的历史」**。它们只回答「以后怎么做」，不回答「上次为什么那样做」。Memory Bank 虽然用了「按项目分文件」的形态，但内容由人手写、无采集、无证据链、无淘汰。dsh-chronicle 的「规则导出到 AGENTS.md」恰好是**从台账反向生成** AGENTS.md——方向相反：这些项目是**从 AGENTS.md 正向读**，dsh-chronicle 是**从会话记录反向提炼**。
- **成熟度**：`agentsmd/agents.md` 25,842 stars（实测）；`continuedev/continue` 36,619 stars、最后推送 **2026-12-03**（实测）；`openai/codex` **137,267 stars**、最后推送 **2026-12-04**（实测）；`anthropics/claude-code` **158,027 stars**、最后推送 **2026-12-04**（实测）
- **最值得借鉴**：**「离得最近的文件优先」+「显式用户指令覆盖一切」**这两条优先级规则。dsh-chronicle 的规则导出应遵循同样的优先级心智：会话内显式指令 > 项目 AGENTS.md > 插件默认，否则导出的规则会和用户手写的打架。
- **明确不该抄**：**把「记忆」等同于「一个 Markdown 文件目录」**。Memori 已经把这一点挑明了（flat markdown files → decisions/constraints disappear）。dsh-chronicle 必须保持事实库的**结构化元数据 + 状态机**，而不是退化成一个大 Markdown 文件夹。

---

## B 类：agent 可观测与审计

### B1. LangSmith

- **机制**：LangChain 系的 tracing / evaluation / deployment 平台。采集走 LangChain callback（可脱离 LangChain 使用），有 OTel 映射（把 `gen_ai.*` 属性映射进去，如 `gen_ai.request.model`、`gen_ai.usage.input_tokens`）。**逐 trace 存全部 span**（输入、输出、工具调用、耗时、token），这是它的核心资产。
- **与 dsh-chronicle 的关键差异**：LangSmith 是**运行期 trace**（一次调用发生了什么），按 trace id 留存，**没有「为什么」这一层**——trace 里只有模型说了什么和调了什么，**没有「当时的约束是什么」「被否决的方案是什么」**。也没有「按周一个文件的编年史」这种给人读的产物；也没有「事实库」这种不随日期过期的层。
- **成熟度**：`langchain-ai/langsmith-sdk` **1,087 stars**、最后推送 **2026-10-16**（实测）；LangChain Inc 整体融资约 **$12M** 起（**第三方**，druce.ai / presenc.ai 口径），具体轮次与估值**未查到**一手可核验来源
- **最值得借鉴**：**trace id 贯穿**——每条决策台账条目都挂一个可回溯的会话/事件引用，点击即跳到原始会话。dsh-chronicle 的「证据链」本质就是这个。
- **明确不该抄**：**默认全量留存所有 span**。LangSmith 的成本模型是「存一切，按量计费」；dsh-chronicle 的成本模型必须相反——**默认只存结论与证据指针，不存全量原文**（零依赖、零云端、可在本地硬盘上活很多年）。

### B2. Braintrust

- **机制**：**评测优先**（eval-first）——把 observability 与 evaluation 视为同一件事。trace + dataset + experiment + LLM-as-judge 评分 + prompt 管理 + playground。
- **与 dsh-chronicle 的关键差异**：Braintrust 的产物是**质量分与回归检测**，不是**决策台账**。它关心「这次输出比上次好吗」，dsh-chronicle 关心「上次为什么那样定」。
- **成熟度**：
  - 融资（**第三方**，多源一致）：2026-02-17 **$80M Series B**，ICONIQ 领投，a16z / Greylock / Elad Gil / Basecase 参与；报道估值 **$800M**；2024-10 Series A **$150M 估值** — [CB Insights](https://www.cbinsights.com/company/braintrust-data/financials)、[FinSMEs](https://www.finsmes.com/2026/02/braintrust-raises-80m-in-series-b-funding.html)（**均为第三方**）
  - 仓库：`braintrustdata/braintrust-proxy` 412 stars、`braintrust-sdk-javascript` 33、`braintrust-sdk-python` 22，均最后推送 2026-11/12（实测）——**开源部分是 SDK，不是平台本体**
- **最值得借鉴**：**「每次改动都跑一遍同一批 case」**的回归心智——dsh-chronicle 每次收口后应能对上一周的条目做一致性自检（例如：本周新增的决策是否都有状态、是否都有来源引用）。
- **明确不该抄**：**用 LLM-as-judge 给自己的台账打分**。dsh-chronicle 的价值是「人能审」，加一层模型评分只会引入 §4 里那些不可信 judge 的问题。

### B3. Arize Phoenix

- **机制**：OpenTelemetry 原生 + **OpenInference 语义约定**（Arize 自有，与 OTel GenAI 并行的一套属性名），带 LLM-as-judge eval、datasets、experiments、prompt 管理、playground。自 v15.10.0（2026-05-15）起能把 `gen_ai.*` 属性转换过来。
- **与 dsh-chronicle 的关键差异**：同 B1/B2——**面向工程师调优，不是面向人的回溯**。开源、自托管友好（对 dsh-chronicle 的「零依赖本地」哲学是可参照的形态）。
- **成熟度**：`Arize-ai/phoenix` **12,534 stars**、最后推送 **2026-12-04**（实测）；Arize AI Series C **$131M**（**第三方**：[VC Maps 汇总](https://vcmaps.com/company/smith.langchain.com)）
- **最值得借鉴**：**OpenTelemetry 原生 + 自有语义约定双轨**。dsh-chronicle 若要产出可观测性，应遵循同样的「先接标准、再加自有字段」次序。
- **明确不该抄**：**自建一套语义约定**。dsh-chronicle 规模远小于 Arize，自造标准只会变成没人读的私有字段。

### B4. AgentOps

- **机制**：面向 agent 的 tracing/eval 平台，覆盖面广（**第三方称支持 400+ LLM 与框架**）。定位 observability-first，不含系统性的质量改进闭环（无 issue clustering、无 auto-eval）。
- **与 dsh-chronicle 的关键差异**：同上，且 **GitHub 最后推送 2026-06-25**，约 5 个多月无更新（实测）——成熟度/活跃度明显低于同业。
- **成熟度**：`agentops-ai/agentops` **5,985 stars**、MIT、最后推送 **2026-06-25**（实测）；融资**未查到**可核验来源
- **最值得借鉴**：**宽框架覆盖清单**的思路（dsh-chronicle 若要支持多 harness）。
- **明确不该抄**：**只做观测不做闭环**。dsh-chronicle 必须有「收口」这个动作（否则就退化成又一个 tracer）。

### B5. OpenTelemetry GenAI 语义约定（关键：状态仍在演进）

- **状态（实测 2026-12-04）**：GenAI 语义约定**已从主 semconv 仓库迁出**，主仓页面明确标注 "This page has moved and is no longer maintained in this repository"，新址 [open-telemetry/semantic-conventions-genai](https://github.com/open-telemetry/semantic-conventions-genai)（**585 stars**，Apache-2.0，创建 **2026-05-05**，最后推送 **2026-12-04**）—— [官方搬迁页](https://opentelemetry.io/docs/specs/semconv/gen-ai/)
- **稳定性（第三方）**：多个评测方指出 **GenAI 约定仍标 Development 而非 Stable**，`invoke_agent` / `execute_tool` / `create_agent` 等 agent span 仍在开发中；**「截至 2026 年中，没有任何 `gen_ai.*` 属性达到 Stable」** — [theairankings](https://theairankings.com/best-llm-observability-tools/)（**第三方**）、[aiobs.cloud](https://www.aiobs.cloud/best-ai-agent-observability-tools/)（**第三方**）；另有源指出约定 2026-06 迁到独立仓，**截至 2026-10-24 尚无 Stable 属性** — [ajayk.sh](https://www.ajayk.sh/blog/llm-observability-tools-compared-2026/)（**第三方**）
- **与 dsh-chronicle 的关键差异**：OTel 是**机器可读的事件流**（span/attribute），适合机器采集与聚合，**不适合作为人的审计产物**；且它对「决策为什么这么定」无表达能力。
- **最值得借鉴**：**属性命名要有稳定契约**。dsh-chronicle 的事实条目字段（kind / status / date / entities / source）应像 OTel 一样被当成**版本化的公开契约**，而不是随手改的内部字段——这正好能借 OTel 的教训（约定频繁变动 → 生态碎片化）。
- **明确不该抄**：**以 span 流为最终产物**。dsh-chronicle 的终态必须是文件。

**B 类小结**：B 类全部是「给工程师的运行期仪表盘」，收费高、需常驻服务、产物不可被人离线审。dsh-chronicle 与它们**不在同一层竞争**——更像互补。真正的威胁不是 B 类，而是 A 类里的 Zep（它用企业合规叙事抢「可审计」心智）和 Hindsight（它用「会学习」叙事抢「会记住」心智）。

---

## C 类：个人工作日志与回溯

### C1. Rewind → Limitless（已死）

- **机制**：持续屏幕录制 + 索引，用于回看「我刚才在干什么」。
- **关键事实**：**Rewind AI 于 2025-12-19 停止录制屏幕与音频**（Meta 收购 Limitless 后），产品并入 Limitless，而 Limitless 自身在 Meta 旗下也在收缩 — [knowledgework.ai](https://knowledgework.ai/guides/rewind-ai-alternative)（**第三方**）；[getoffgridai.co](https://getoffgridai.co/articles/rewind-vs-microsoft-recall-vs-screenpipe-vs-pieces-vs-off-grid-ai-2026-screen-memory-compared/)（**第三方**，明确写 "Capture stopped 19 December 2025; not sold"）
- **与 dsh-chronicle 的关键差异**：录屏记录的是**屏幕上的表像**，不是**决策的理由**。三个月后回看录像依然不知道「为什么当时那么定」——它只回答「当时屏幕上是什么」。且它无结构、无淘汰、无法 grep 语义。
- **最值得借鉴**：**「回溯必须在本地可查」**的诉求本身（这是真实市场），以及它失败的方式提醒：**纯记录不加工 = 无价值**。
- **明确不该抄**：**全量留存原始媒体**。dsh-chronicle 必须「存结论 + 存指针」，不存原始会话全文副本（否则存储与隐私双输）。

### C2. Screenpipe（screenpipe/screenpipe）— 本组最强

- **机制**（读自官方 README，2026-12-04）：**事件驱动本地录制**——监听 app 切换/点击/输入停顿/滚动，只有真正变化时才截屏，并同时抓 **accessibility tree**（OS 已知的结构化文本），无 accessibility 时回退 OCR；音频用本地 **Whisper (Large-V3-Turbo)** 转写 + 说话人分离。存储：**本地 SQLite + FTS5 全文索引** + 媒体文件。API：本地 REST `localhost:3030` + JS SDK + **MCP server**（`npx screenpipe-mcp`）。**Pipes** = 用 markdown 文件（`pipe.md`）定义的**定时 AI agent**，内置 `meeting-summary` / `day-recap` / `standup-update` / `time-breakdown` / **`ai-prompt-journal`（捕获发给 AI 工具的每个 prompt，存到 Obsidian 或本地 markdown）** / `video-export`。
  - **三条最重要的设计**（对 dsh-chronicle 直接适用）：
    1. **管道级数据权限**：`pipe.md` 的 YAML frontmatter 声明 `allow-apps` / `deny-windows` / `allow-content-types` / `time-range` / `days` / `allow-raw-sql: false`，**三层确定性强制**（skill gating → agent 拦截 → server 中间件 per-pipe 加密 token），明确「不是靠 prompt 约束」。
    2. **捕获留在本机，云端 AI / 同步 / 团队存储走不同数据路径**。
    3. **「工作流发现」**：从几次真实运行中发现重复工作，产出**带证据链接的发现报告**（触发器、重复步骤、决策、例外、证据缺口），再交给任意 agent 执行。
- **与 dsh-chronicle 的关键差异**：screenpipe 采集**屏幕与音频**（人做什么），dsh-chronicle 采集**agent 会话与决策**（为什么那么定）。screenpipe 的产物是**时间线 + 工作流 + 可搜索历史**，dsh-chronicle 的产物是**决策台账 + 编年史 + 事实库**。两者其实互补——screenpipe 的 `ai-prompt-journal` pipe 已经把「AI prompt 日志」写进 Obsidian，正好是 dsh-chronicle 数据源的一个近邻。
- **成熟度**：
  - GitHub **22,649 stars**、最后推送 **2026-12-04**（**YC S26**，README 标题即 "[ screenpipe | YC S26 ]"）——**本组唯一有顶级 VC 背书者**
  - 定价（**官网 README 指向 pricing 页；具体数字来自第三方**，口径略冲突）：Free $0（单设备）/ Basic $21–25 per 月（$250/年）/ Business $42–50 per seat per 月（$500/seat/年）/ Enterprise 定制 — [screenpipe.com/pricing](https://screenpipe.com/pricing)（**官网**）；第三方数字见 [theaiagentindex](https://theaiagentindex.com/agents/screenpipe)（$25/月）、[aisotools](https://aisotools.com/pricing/screenpipe)（$21/月）——**两者不一致，以官网为准**
  - 许可证：**Screenpipe Commercial License（source-available）**，个人非商用免费，商用需许可（官方 README 明示）——与 dsh-chronicle 的零依赖开源路线不同
  - 公司：Negentropy Labs, Inc.，2024 成立，旧金山
- **最值得借鉴**：**Pipes 的「markdown 定义 + YAML 前置元数据声明权限」**模式。这几乎就是 dsh-chronicle 事实库条目该有的样子：**条目正文是 Markdown（人可读），前置元数据声明 kind/status/日期/实体/来源（机器可查）**。另外**三层确定性权限强制**（不靠 prompt）是 dsh-chronicle 若要加「导出/回灌给 agent」功能时的安全范式。
- **明确不该抄**：**screen capture / OCR / 音频转写这一整条采集栈**。它重、吃资源（README 自述 5–20% CPU、0.5–3GB RAM）、有隐私负担，且解决的不是 dsh-chronicle 的问题。

### C3. Obsidian / Logseq 每日笔记

- **机制**：本地优先的 Markdown 知识库。Obsidian：笔记 = 磁盘上一个 Markdown 文件，双向链接 + 知识图谱 + Canvas，社区插件数千；官方立场「No one else can read them, not even us」— [obsidian.md](https://obsidian.md/)（**官网**）。Logseq：outliner + 块级引用，日记按日文件。
- **与 dsh-chronicle 的关键差异**：它们是**通用笔记容器**，不采集、不结构化、不淘汰、不做决策语义。dsh-chronicle 的产物**就是给 Obsidian 打开的 vault**——这是互补关系而非竞争。Obsidian 社区已有 MADR Author 插件（直接写 MADR 格式 ADR 进 vault，带缺节检查）— [Obsidian 社区](https://community.obsidian.md/plugins/madr)（**官网**）
- **成熟度**：Obsidian 为闭源商业产品，用户规模**未查到可核验数字**；社区插件 MADR Author 下载量 **117**（**官网/第三方**：[obsidianstats](https://www.obsidianstats.com/plugins/madr)）
- **最值得借鉴**：**双链 + 反链**。dsh-chronicle 的实体共现图若升级为 Obsidian 原生 `[[wiki-link]]`，vault 打开即得图谱视图，零额外成本。**以及 MADR Author 的「缺节检查 + 残留模板占位符检测」**——dsh-chronicle 的规则导出应有同类校验（导出的规则条目是否缺字段、是否残留占位符）。
- **明确不该抄**：**通用笔记的手工组织负担**。dsh-chronicle 必须全自动收口，不能变成「又一件要你手动整理的事」——这是 Memory Bank 类方案失败的原因。

### C4. Geekbot 等站会机器人

- **机制**：Slack/Teams 定时催答 → 收集结构化回复（昨日/今日/阻碍）→ 汇总成日报。
- **与 dsh-chronicle 的关键差异**：站会是**当下快照 + 人主动填**，且**内容随时间消失**（只有最近一版）；dsh-chronicle 是**历史累积 + 自动采集 + 不随日期过期的事实层**。
- **成熟度**：**未查到**可核验的一手用户数；Geekbot 自称 200,000+ 用户、295 条 Capterra+G2 评论（**官网宣称**：[geekbot.com/blog/slack-standup-bot](https://geekbot.com/blog/slack-standup-bot)）
- **最值得借鉴**：**「固定三问」的结构**（昨日/今日/阻碍）作为每日收口纲要的模板骨架——低成本、高信息密度。
- **明确不该抄**：**依赖人手工填写**。dsh-chronicle 必须从会话自动采集，人工填写只能是补充。

### C5. ADR 工具链（adr-tools / MADR / adr-manager / Log4brains）

- **机制**：把决策记录固化成 **Nygard / MADR 格式的编号 Markdown 文件**（`doc/adr/0001-xxx.md`），用 supersede 链表达「这条被哪条取代」；`adr-tools`（Nat Pryce 的 Bash CLI，`adr init` / `adr new` / `adr new -s 9`）做编号与取代关系；Log4brains 把目录渲染成静态站；adr-manager 提供 Web 表单 + VS Code 扩展 + MADR 模板。
- **与 dsh-chronicle 的关键差异**：**ADR 是手写的、有模板的、通常在写决策当下写**；dsh-chronicle 是**事后从会话记录自动提炼**。ADR 是「文档类型」，dsh-chronicle 是「采集+提炼流水线」。但 ADR 的 `Status`（proposed/accepted/superseded）和 `supersedes` 字段正是 dsh-chronicle 事实库应该抄的状态机。
- **成熟度**（实测）：
  - `npryce/adr-tools` **5,795 stars**、最后推送 **2024-04-25**（实测）——**两年半无更新**，但被广泛使用
  - `thomvaill/log4brains` **1,616 stars**、Apache-2.0、最后推送 **2024-12-17**（实测）
  - `adr/adr-manager` **167 stars**、MIT、最后推送 **2026-05-18**（实测）
  - `adr/adr-tools`（组织仓）25 stars、最后推送 **2020-12-21**（实测）
  - ADR 社区目录 [adr.github.io/adr-tooling](https://adr.github.io/adr-tooling/)（更新 2026-09-23）
  - 第三方观察：**「没有主导工具，这本身是个信号——这个领域很年轻」** — [docs.align.tech](https://docs.align.tech/blog/adr-tools-compared/)（**第三方**，2026-05-23）
- **最值得借鉴**：**`supersedes` / `superseded-by` 双向链 + 显式 Status 状态机**。这是「三个月后查不出那天为什么那么定」的直接解药：一条决策被推翻时，**旧条目仍在、指向新条目**，历史不被抹掉。
- **明确不该抄**：**手写模板的录入成本**。ADR 要求人在决策当场写模板；dsh-chronicle 的场景恰恰是「当时没写，三个月后想知道」。抄 ADR 的**格式与状态机**是对的，抄「人工填模板」会直接杀死产品价值。

---

## 4. 趋势问题一：agent memory 基准与公开批评（结论明确）

**存在公开基准，且缺陷已被多方公开审计，结论是「当前所有公开记忆榜单分数都不可直接采信」。**

**基准本体**
- **LoCoMo**（UNC Snapchat，2024-08）：长期对话记忆基准 — [snap-research.github.io/locomo](https://snap-research.github.io/locomo/)、[github.com/snap-research/LoCoMo](https://github.com/snap-research/LoCoMo)
- **LongMemEval**（UCLA + 腾讯 AI Lab + UCSD，ICLR 2025，arXiv 2410.10813）：500 题、五种核心能力（information extraction / multi-session reasoning / temporal reasoning / knowledge update / abstention）— [arxiv.org/abs/2410.10813](https://arxiv.org/abs/2410.10813)、[ICLR PDF](https://proceedings.iclr.cc/paper_files/paper/2025/file/d813d324dbf0598bbdc9c8e79740ed01-Paper-Conference.pdf)、[github.com/xiaowu0162/LongMemEval](https://github.com/xiaowu0162/LongMemEval)（2025-02 接收，2025-09 清理过历史会话）
- **LoCoMo-Refined**（2026-04 第三方重标定）：[mem-eval-suite/LoCoMo_refined](https://github.com/mem-eval-suite/LoCoMo_refined)（**678 stars**，创建 2026-04-11）

**公开批评（这是最有价值的部分）**
1. **答案键本身有错 + judge 过宽**：「我们审计了 LoCoMo：**6.4% 的答案键是错的**，且 LLM judge **最多接受 63% 的蓄意错误答案**」；并指出 LongMemEval-S 常被当作替代，但每题的语料都能塞进现代上下文窗口，失去长程压力 — [Penfield Labs, 2026-04-08](https://penfieldlabs.substack.com/p/we-audited-locomo-64-of-the-answer)（**第三方审计**）；[Reddit 讨论](https://www.reddit.com/r/AIMemory/comments/1s1jlnd/serious_flaws_in_two_popular_ai_memory_benchmarks)
2. **重跑研究**：47,253 个已公开答案、50 个答案集（36 LoCoMo + 14 LongMemEval-S）、10 家记忆厂商，公开重打分 — Zenodo DOI **10.5281/zenodo.23316414**，发布 **2026-10-12**（[DOI](https://doi.org/10.5281/zenodo.23316414)）
3. **judge 敏感性的量化**：仅改评分 prompt、不改任何答案，分数从 **55.8% → 81.4%（+26 点）**；同一产品 58 → 95 — [braindetox.kr](https://braindetox.kr/en/posts/memory_benchmark_scores_reliability_2026.html)（**第三方**）；[The Benchmark Theatre, 2026-05-20](https://essays.bloo-mind.ai/posts/2026-05-20-mem-eval/)
4. **厂商宣称 vs 独立复现**：Zep 官方 LongMemEval **71.2%**（gpt-4o），独立复现测得 **63.8%**，差 **7.4 点** — [agentos.sh](https://agentos.sh/blog/memory-benchmark-transparency-audit/)（**第三方**，引 arXiv:2512.13564）
5. **重标定结果**：LoCoMo-Refined 报告 judge 与人工标注一致率从 **43.67% → 86.33%**，**重打分后各系统掉 15–22 个百分点** — [LoCoMo_refined README](https://github.com/mem-eval-suite/LoCoMo_refined)（**项目自述**）；[hysenlabs 复核](https://hysenlabs.com/projects/mem-eval-suite-locomo-refined)（**第三方**）
6. **实现层面的 bug**：Mem0 仓库内的 LoCoMo 参考实现 `evaluation/run_locomo_benchmark.py` 有 refusal matcher bug — arXiv **2604.10981**（[arXiv](https://arxiv.org/html/2604.10981v1)，2026-04-13）
7. **基准与生产脱节**：Label Studio 指出 LoCoMo 用虚构对话、LongMemEval 用脚本化交互，**都无法判断「用户在会话中途改变主意时，agent 是否更新了已存事实」** — [Label Studio](https://labelstud.io/learning-center/how-to-evaluate-agent-memory)（**第三方**）
8. **过拟合警告**：有实测案例显示「对 LoCoMo/LongMemEval 过拟合到基准读数 87%，而现场支持准确率只有 60 多」 — [sunny34.com](https://www.sunny34.com/blog/posts/memory-benchmark-harness.en.html)（**第三方**）

**结论**：(a) 基准存在且被广泛引用，但**公开、可复核的审计表明 LoCoMo/LongMemEval 的分数主要反映 judge 配置而非系统能力**；(b) 基准测的是「召回并作答」，**不测「决策是否留了证据链、是否可被人复核、过期知识是否被正确标记」**；(c) 这对 dsh-chronicle 是**利好**：主流记忆系统的分数并不代表它们解决了「决策可追溯」问题，而这个能力**至今没有公认基准**——dsh-chronicle 若要建立护城河，应当**自己定义并公开这个领域的评测**（例如「决策可追溯性」测试集），而不是去追 LoCoMo 分数。

---

## 5. 趋势问题二：AGENTS.md 与规则文件标准化进展

**结论：已从「事实惯例」升级为「有治理实体的开放标准」，但格式层面刻意保持零 schema，生态呈「一主多从」格局。**

**时间线（可核验）**
- 2025-08：OpenAI 为 Codex 发布 AGENTS.md；当时已被 **20,000+** GitHub 仓库采用 — [InfoQ, 2025-08-27](https://www.infoq.com/news/2025/08/agents-md/)（**第三方**）
- **2025-12-08**：AGENTS.md 通过 Technical Charter，成为 **"AGENTS.md, a Series of LF Projects, LLC"**（Linux Foundation 实体） — [Charter PDF](https://raw.githubusercontent.com/agentsmd/agents.md/main/Technical_Charter.pdf)（**官网**）
- **2025-12-09**：OpenAI 联合创立 **Agentic AI Foundation (AAIF)**（Linux Foundation 下），**捐赠 AGENTS.md**，与 Anthropic 的 MCP 一同成为 AAIF 的标准 — [OpenAI 官方公告](https://openai.com/index/agentic-ai-foundation/)（**官网**）
- 2026-08：官网称 **60,000+** 开源项目采用（一年内 3 倍） — [agents.md](https://agents.md/)（**官网宣称**）；[pochanglab 复核](https://pochanglab.com/en/blog/why-agents-md-won-ai-coding-standard)（2026-08-30 记为「官方 GitHub 仓库 30 天内 +N 颗星」量级；**第三方**）
- 2026-11-04：**Claude Code v2.1.277 起支持读取 AGENTS.md**（当工作目录及其上级无 `CLAUDE.md` 时） — [groundrule docs](https://docs.groundrule.dev/guides/what-is-agents-md/)（**第三方**，复核自官方文档）、[rulesfile 周报 2026-11-04](https://rulesfile.beehiiv.com/p/claude-code-reads-agents-md-now-plus-4-new-stacks)（**第三方**）

**格式现状（官网原文）**
- **无必填字段、无 schema**：「AGENTS.md is just standard Markdown. Use any headings you like; the agent simply parses the text you provide.」
- **优先级规则**：「The closest AGENTS.md to the edited file wins; explicit user chat prompts override everything.」
- **monorepo 嵌套**：可逐包放置，最近者优先；OpenAI 自家仓库当时有 **88 个** AGENTS.md
- **兼容矩阵**：agents.md 官网列出 Codex、Jules、Factory、Aider、goose、opencode、Zed、Warp、VS Code、Devin、Junie、Cursor、RooCode、Gemini CLI、Kilo Code、Phoenix、Semgrep、GitHub Copilot Coding Agent、Ona、Windsurf、Augment Code、amp 等 20+ 工具 — [agents.md](https://agents.md/)

**格局判断**
- 「一主多从」：AGENTS.md 是通用层，但每家仍有私有格式（Cursor `.cursor/rules/*.mdc`、Claude `CLAUDE.md`、Gemini `GEMINI.md`、Windsurf `.windsurfrules`、Copilot `.github/copilot-instructions.md`、Devin `.devin/rules/`）。有 tracker 统计 **8 个工具 × 13 种文件类型 = 104 个单元格** — [rulefiles.dev/matrix](https://rulefiles.dev/matrix/)（**第三方**，2026-11-04 复核），并用 "unverified" 诚实标注未在官方页找到的格子
- 存在 **lint / init / coverage / MCP bridge** 等周边工具链（`shriramkv/agentsmd-init` 31 stars、`agentsmd-lint` 25、`agentsmd-coverage` 28、`agentsmd-mcp-bridge` 24，均 2026-07/08 最后推送，实测）——**说明格式本身已是共识，工具层在补**
- **学术侧**：arXiv **2602.14690**「Configuring Agentic AI Coding Tools: An Exploratory Study」（2026-03-28）系统分析了这类版本化的仓库级配置产物 — [arXiv](https://arxiv.org/html/2602.14690v4)

**对 dsh-chronicle 的直接含义**：dsh-chronicle 的「规则导出到 AGENTS.md」应严格按官网规范写（纯 Markdown、无 schema、最近者优先、用户 prompt 优先），**且应视为「生成物」而非「真源」**——真源是事实库，AGENTS.md 是可再生的派生物。这一点 Zep 的博客正好唱反调（「markdown 文件不 scale」），但那是针对「给 agent 召回」的用法，不适用于「给 agent 执行的确定性规则」。

---

## 6. 趋势问题三：MCP memory server 生态现状

**结论：官方注册表已成规模，memory 类目是其中最拥挤的类目之一；标准正在向「多事实形态 + 结构化输出 + MCP 原生」收敛，但远未收敛完毕。**

**规模（实测/第三方分列）**
- 官方注册表 `modelcontextprotocol/registry` **7,531 stars**、最后推送 **2026-12-03**；`modelcontextprotocol/servers` **92,504 stars**、最后推送 **2026-11-30**（实测，2026-12-04）
- 注册表规模（**第三方**，口径差异大，务必注意）：69,582 servers（agents.datacensus.org 标注 live） / 30,375 servers（2026-09-10 快照） / 约 81,316 总量（另一口径）— [agents.datacensus.org/mcp](https://agents.datacensus.org/mcp)、[dev.to 分析](https://dev.to/amareswer/the-mcp-registry-by-the-numbers-38nc)。**注：官方注册表 API 实测返回的 `metadata.count` 只反映当页返回数（100），未提供精确总量**
- **memory & knowledge 类目：3,423 servers，占注册表 4.2%，其中 1,951 个带远程 endpoint；2026-12 单月新增 86 个** — [agents.datacensus.org/mcp/category/memory-knowledge](https://agents.datacensus.org/mcp/category/memory-knowledge/)（**第三方统计，2026-12-03 口径**）
- Glama 口径：**6,058** 个 memory server 中收录 20 个（**第三方**）— [glama.ai/mcp/best/memory](https://glama.ai/mcp/best/memory)（2026-11-30 更新）
- 实测：**48 个 memory server 被实测，只有 41 个有排名；7 个因「无通过的 tool call」或「<50 stars」被排除**（含 Inkvault、QuoteMem、lbrain agent memory、Memory(Python)）— [testedmcp.com](https://testedmcp.com/best/memory-mcp-servers/)（**第三方**）

**协议侧进展**
- MCP 规范自 2025-06-18 起支持工具声明**结构化输出 schema**，agent 可拿到类型化结果而非裸字符串 — [m-i-n-d.ai](https://www.m-i-n-d.ai/mcp-memory-server)（**第三方**）
- OTel 已有 **MCP 语义约定**（`semconv/gen-ai/mcp/`），但同 GenAI 其余部分一样**已随 GenAI 约定整体迁出主仓**，且未达 Stable — [opentelemetry.io/docs/specs/semconv/gen-ai/](https://opentelemetry.io/docs/specs/semconv/gen-ai/)（**官网**，实测确认搬迁）
- 主流记忆产品几乎全部提供 MCP 出口：Zep（官网明列 MCP + SDK，多框架/多客户端矩阵）、Mem0（`mem0ai/mem0-mcp`，Python 包 / Docker / Smithery 三种形态）、Hindsight、Supermemory、Cognee、screenpipe（`npx -y screenpipe-mcp@latest`）、Graphiti（`mcp-v1.1.5` 发布于 2026-11-24，实测 PyPI `graphiti-core` 0.32.1 同日）

**生态痛点（第三方共识）**
- **存储语义混乱**：同名工具名不代表相同存储行为 — [mcpfolio.com](https://www.mcpfolio.com/directory/memory)（**第三方**）：Memory Server 声明为「带 observations 与类型化关系的实体」，而其他实现的 model 完全不同
- **可用性参差**：48 测 41 排，7 个无通过调用（testedmcp）
- **对「团队可见性」有明确需求**：「Teammates' AI sees it / Who sees what / How tools connect / People read and fix it / Source on each fact」被列为选型维度 — [dev.to/cdbuckner](https://dev.to/cdbuckner/mcp-memory-for-teams-in-2026-ten-options-compared-c44)（**第三方**，2026-11-26）
- **本地 vs 托管两派**：mnemoverse 对比 13 个 memory MCP server，Pathrule 对比列出「本地一个 JSONL 文件」到托管服务的谱系 — [mnemoverse](https://mnemoverse.com/docs/library/memory-mcp-servers-compared)（**第三方**，2026-11-14 更新）、[pathrule](https://www.pathrule.io/writing/memory-mcp-servers-for-ai-coding-agents)（**第三方**）

**对 dsh-chronicle 的直接含义**：MCP memory server 已经**极度拥挤**（3,423 个同族产品），所以 dsh-chronicle **绝不能以「又一个 memory MCP server」的身份进入**。它应该做的是**反向的**：作为**只读的审计/台账查询端点**（`查询某天为什么那么定` / `查这个决策链`），而不是可写的记忆注入器——因为可写记忆位已经被 Mem0/Hindsight/Supermemory/Zep 占满且各有融资与云。

---

## 7. 判断：dsh-chronicle 的差异化护城河站不站得住（≤300 字）

**站得住，但很窄，且需要主动加固。**

**站得住的部分**：三个痛点里，只有一个没人真正解决——「三个月后查不出那天为什么那么定」。A 类全部停在「把事实喂回 agent」（Mem0 70k 星、Hindsight 64.7k 星、claude-mem 121.6k 星，无一例外），B 类停在「给工程师看 trace」，C 类停在「录屏/手写 ADR」。更关键的是：**这个领域至今没有公认基准**（LoCoMo/LongMemEval 被多方审计证明分数主要反映 judge 配置），而「决策可追溯性」无人定义。dsh-chronicle 天然站在这个空白上，且其产物（可 grep 的 Markdown + 结构化元数据 + 证据指针）恰好是唯一同时满足「人能审」和「Obsidian 可开」的形态——Memori 已经公开把「flat markdown 文件」列为反面教材，证明这个需求真实存在。

**站不住的部分**：护城河是**工程能力，不是专利、不是网络效应、不是数据**。三处风险：(1) Zep 已明确写「markdown 文件不 scale」，万一大厂下场做企业审计台账，位置会被挤；(2) 零依赖+零云=零收入，若无付费锚点，70k 星的对手随时用云资源碾压；(3) A 类正在把「记忆」做成**双向图谱**，dsh-chronicle 若停在「只查不写」，可能被反向吸收。

**建议的三条加固**：(a) **立刻定义并公开「决策可追溯性」评测**，占住无人占的标尺；(b) 学 ADR 的 `supersedes` 双向链 + 学 Zep 的 end-dating，学 screenpipe 的**三层确定性权限强制**（不靠 prompt）——这三条是低成本高辨识度的护城河；(c) 走 **MCP 只读审计端点**而非可写记忆，明确写在产品首页：「我们不做召回，我们做取证」。**不抄**：任何形式的「让 LLM 自动判断什么值得记住」——那会一次性摧毁全部可信度。
