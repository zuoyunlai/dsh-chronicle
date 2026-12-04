/**
 * dsh-chronicle · 起居注 —— Host 半边
 *
 * P1：采集 → 纲要 → 规则打分 → 落周文件 →（可选）git commit。
 * 全部离线：不调模型、不联网、不依赖任何第三方插件。
 *
 * 依赖面：只硬依赖 tools；fs 未用（插件私有数据走 node:fs），
 * llm / systemPrompt 在 P2 / P3 才接。其余服务只做就绪探测。
 *
 * 目录语义（别混）：
 *   dataDir  = 私有数据（events/*.jsonl、state.json）—— 删了不可重建
 *   vaultDir = 产物（chronicle/*.md、entities/、facts/）—— 删了能重跑
 */
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { appendFile } from 'node:fs/promises'

import { dayKey, settledDays, weekId, applyCloseLedger, migrateStamps } from './lib/time.js'
import { EventBuffer, prepareRow } from './lib/ingest.js'
import { closeDay, previewDay } from './lib/close.js'
import { scoreDayWithLlm } from './lib/llm.js'
import { buildTurnTextIndex } from './lib/outline.js'
import { loadEntries, loadEdges, searchEntries, buildInjectLine } from './lib/recall.js'
import { createChronicleApi, registerChronicleRoutes } from './lib/api.js'
import { backfillDay, withTimeoutAndAbort } from './lib/backfill.js'
import { readFacts, bumpFactHits, bumpFactExposures, persistFacts, migrateFactWorkspaceIds, writeFactsIndex } from './lib/facts.js'
import { bumpEntityHits } from './lib/entitypages.js'
import { reviewCandidates, renderRulesMarkdown, diffExport } from './lib/rules.js'
import { readArcs } from './lib/arcs.js'
import { buildViz } from './lib/viz.js'
import { neighborsOf, loadGraph, attachFactNodes } from './lib/entities.js'
import { diagnose, formatDiagnosis } from './lib/doctor.js'
import {
  appendEvents,
  listEventDays,
  readEvents,
  readState,
  writeState,
  ensureVault,
  writeAtomic,
  readMaybe,
  eventDayStamps,
  pruneEventDays,
  sweepTmpFiles,
  ensureDir,
} from './lib/store.js'
import { createSerializer } from './lib/serialize.js'
import { TOOL_SCHEMAS } from './lib/schemas.js'

/**
 * schemastery 是**宿主 peer**，不是我们的依赖：
 *   - 从 npm 装进 profile 时，Node 从 profile/node_modules 解析到它（正常路径）
 *   - 用 `file:` / link 直接链接本仓库时，Node 从仓库真实路径向上找，找不到
 *     （实测 ERR_MODULE_NOT_FOUND ... imported from ...\dsh-chronicle\index.js）
 * 所以做容错导入：拿不到就不声明 Config（插件照常加载，只是没有设置页）。
 *
 * 用同步 `createRequire` 而不是 `await import()`：
 * DSH ENTRY 规范 C-10（DSC-10）明确要求**模块作用域不得有 top-level await**，
 * 因为它会让每个 importer 的求值等待，宿主也没法挂清理钩子。
 * schemastery 是 CJS/ESM 双入口，require 拿得到。
 */
const Schema = (() => {
  try {
    const req = createRequire(import.meta.url)
    const loaded = req('@deepseek-ai/schemastery')
    return loaded?.default ?? loaded ?? null
  } catch {
    return null
  }
})()

/** 与 cordis.patch.yml 的 insert id 保持一致。 */
export const name = 'dsh-chronicle'

/** 只硬依赖 tools；其余服务在运行时按需探测。 */
export const inject = ['tools']

/** 当前实现阶段。 */
export const PHASE = 'P6'

const VERSION = '2.6.2'

/** 每攒多少条事件就落一次盘。 */
const FLUSH_EVENTS = 20

/** 缓冲最长多久落一次盘（毫秒）。 */
const FLUSH_MS = 15_000

export const Config = Schema
  ? Schema.object({
      vaultDir: Schema.string()
        .default('~/dsh-chronicle-vault')
        .description('产物目录（Obsidian 直接 Open as vault 这一层）。默认独立库，不放进任何 DSH 工作区。'),
      dataDir: Schema.string()
        .default('')
        .description('私有数据目录。留空 = $DSH_HOME/dsh-chronicle（无 DSH_HOME 时退到 ~/.dsh/dsh-chronicle）。'),
      // closeAt 已移除（2026-11-10 方案 B）：收口不再挂在固定时刻。
      // 旧配置里的 closeAt 会被忽略 —— ping 里会明确写「已弃用」。
      tickMinutes: Schema.number()
        .min(1)
        .max(60)
        .default(5)
        .description('轮询间隔（分钟）。只判断"该不该收口"，不承担重活。'),
      weekFile: Schema.boolean()
        .default(true)
        .description('按周一个文件（2026-W45.md）。关掉退回按天——一年 365 个文件会拖垮 Obsidian 的 graph view。'),
      includeSubagent: Schema.boolean()
        .default(false)
        .description('是否收录子代理会话。默认不收，子代理的流水会把日报淹没。'),
      importanceFloor: Schema.number()
        .min(1)
        .max(5)
        .default(3)
        .description('低于此分折叠进附录（不丢弃——丢了会让人怀疑漏记）。'),
      injectLine: Schema.boolean()
        .default(true)
        .description('是否在上下文里注入那一行概览（P3 起生效）。'),
      injectBudget: Schema.number()
        .min(0)
        .max(400)
        .default(140)
        .description('注入行的字符上限（含 [chronicle] 前缀）。注入规则是**一行一条事实**，不拼接。'),
      injectTtlDays: Schema.number()
        .min(0)
        .max(365)
        .default(30)
        .description(
          '注入行只取「最近 N 天还出现过」的事实（复现过的按最后一次复现续期）；0 = 不限。' +
            '2026-12-04 评审实测：不带 TTL 时同一条坑被连续注入 21 天、所有工作区都躲不开。',
        ),
      redact: Schema.boolean()
        .default(true)
        .description('写入磁盘前脱敏（密钥 / 令牌 / 私钥块 / 手机号 / 身份证 / 邮箱）。强烈建议不要关。'),
      maxEventsPerDay: Schema.number()
        .min(50)
        .max(20000)
        .default(5000)
        .description(
          '单日事件条数上限；超出后丢弃并计数（state.dropped）。默认 5000：实测一天真实事件约 1200 条，' +
            '原来的 400 太紧且按「每进程」计数，会静默丢掉会话尾部（最新的对话）。',
        ),
      gitCommit: Schema.boolean()
        .default(true)
        .description('生成后自动 git commit（只本地，绝不 push）。vault 必须是独立仓库。'),
      entityRule: Schema.string()
        .default('off')
        .description(
          '实体页门槛。默认 off = 冻结（2026-11-13 产品反哺：28 个实体页里 20 个是源码文件名，' +
            '信息增益低于维护成本；图谱仍照写、面板可视化不受影响）。' +
            'on-hit = 被召回命中过一次；score = ★≥entityMinScore；always = 全建。',
        ),
      scoring: Schema.string()
        .default('llm')
        .description(
          '打分档位：llm = 每天一次调用把规则筛出的候选整理成真正的一天（有日结、有判别信号/重评条件；失败自动退回 rule）；' +
            'rule = 纯规则（零成本、永远可用，但没有日结）。2026-12-04 评审 §5.2-B：默认档改为 llm，rule 保留为降级。',
        ),
      llmTimeout: Schema.number()
        .min(10)
        .max(600)
        .default(120)
        .description('LLM 打分超时（秒）。超时即退回规则分；没有它时 provider 挂起会让收口永久卡住。'),
      entityMinScore: Schema.number()
        .min(1)
        .max(5)
        .default(4)
        .description('entityRule=score 时的分数门槛。'),
      uiLocale: Schema.string()
        .default('auto')
        .description('面板界面语言：auto（跟随宿主/浏览器）/ zh / en。'),
      panel: Schema.boolean()
        .default(true)
        .description('是否注册 Web 面板入口（P4 生效）。'),
      panelGuard: Schema.string()
        .default('loopback')
        .description(
          '面板路由的入口守卫（2026-11-13 审计 P1-1）。loopback = 只接受回环 peer 与回环 Host 的 GET/HEAD；' +
            'off = 关掉守卫（仅当你在局域网里直接访问面板、且清楚私有日志会暴露给该网段时才设）。',
        ),
      keepDays: Schema.number()
        .min(0)
        .max(3650)
        .default(0)
        .description('原始 JSONL 保留天数，0 = 永久。'),
    })
  : undefined

function expandHome(input) {
  if (typeof input !== 'string' || input === '') return ''
  if (input === '~') return homedir()
  if (input.startsWith('~/') || input.startsWith('~\\')) return join(homedir(), input.slice(2))
  return input
}

function resolveDirs(config) {
  const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh')
  return {
    dataDir: expandHome(config.dataDir) || join(dshHome, 'dsh-chronicle'),
    vaultDir: expandHome(config.vaultDir),
  }
}

function probeServices(ctx) {
  const wanted = ['tools', 'fs', 'llm', 'sessionQuery', 'timer', 'systemPrompt']
  const out = {}
  for (const key of wanted) {
    try {
      out[key] = Boolean(ctx.get(key))
    } catch {
      out[key] = false
    }
  }
  return out
}

/** 取可选服务：拿不到就返回 undefined，绝不让一个服务把插件加载拖死。 */
function optionalService(ctx, key) {
  try {
    return ctx.get(key) || null
  } catch {
    return null
  }
}

/** 回捞状态的人话版本：进行中 / 完成 / 出错 三种形态必须能区分。 */
function renderBackfill(backfill) {
  if (!backfill) return '（还没跑）'
  const progress =
    backfill.total && backfill.nextIndex ? ` · 进度 ${backfill.nextIndex}/${backfill.total}` : ''
  if (backfill.running) {
    return `${backfill.day || '?'} 后台进行中 · 已读 ${backfill.sessions ?? 0} 个会话 / ${backfill.rows ?? 0} 条事件${progress}`
  }
  const parts = [`${backfill.day || '?'} · 会话 ${backfill.sessions ?? 0} · 事件 ${backfill.rows ?? 0}`]
  if (backfill.total) parts.push(`候选 ${backfill.total}`)
  if (backfill.noEvents) parts.push(`当天无动静 ${backfill.noEvents}`)
  if (backfill.slow) parts.push(`跳过卡死 ${backfill.slow}`)
  if (backfill.done === false) parts.push(`未完成${progress}（3 秒后续补）`)
  if (backfill.error) parts.push(`错误 ${backfill.error}`)
  return parts.join(' · ')
}

export function apply(ctx, config) {
  const { dataDir, vaultDir } = resolveDirs(config)
  const buffer = new EventBuffer({ dataDir, maxEventsPerDay: config.maxEventsPerDay })

  /** @type {any} */
  let state = null
  let closing = false
  let disposed = false
  let lastError = ''
  // 被 lookback 截掉的待补收口日（P2-9：不能静默丢）
  let lastCatchUpDropped = []
  // 已收口但因回捞补进新事件而需要重收的天
  let lastRevisited = []

  async function getState() {
    if (!state) state = await readState(dataDir)
    return state
  }

  /**
   * 落盘串行化。
   * 0.2.2 实测：boot、session/flush、定时器、攒够阈值四处都可能同时调 flushNow，
   * 两次 flush 会在 `pending.delete(day)` 之前各自读到同一批行 ⇒ 写出重复行。
   */
  const serializeFlush = createSerializer()
  const flushNow = () => serializeFlush(() => doFlush())

  async function doFlush() {
    // 卸载之后一律不再写盘：启动序列、回捞续补与定时器都可能比卸载活得久
    // （2026-11-13 审计 P1-8：disposed 原来只挡启动序列）
    if (disposed) return 0
    const written = await buffer.flush({
      appendEvents,
      // 跨进程去重：第一次写某天之前先把磁盘上已有的 sid#seq 读进来，
      // 宿主重启后重放的事件不会再被写第二遍。
      loadSeen: async (day) => {
        const read = await readEvents(dataDir, day)
        return read.rows.map((row) => `${row.sid}#${row.seq}`)
      },
    })
    // 有写入、或有丢弃时要落 state：只丢不写的那一 tick 也要把「丢了多少」记下来，
    // 否则超限完全不可见（2026-11-13 审计 P2：原来是累计值冒充今日值）
    if (written > 0 || buffer.dropped > 0) {
      const s = await getState()
      s.lastTickAt = Date.now()
      if (buffer.dropped > 0) {
        s.dropped = (s.dropped || 0) + buffer.dropped
        // 按天记账：体检要报「今天丢了多少」，累计值做不到这件事
        s.droppedByDay = { ...(s.droppedByDay || {}) }
        for (const [day, count] of buffer.droppedByDay) {
          s.droppedByDay[day] = (s.droppedByDay[day] || 0) + count
        }
        buffer.dropped = 0
        buffer.droppedByDay.clear()
      }
      await writeState(dataDir, s)
    }
    return written
  }

  /** 回捞状态：供 ping 报出「本次补了多少会话/事件」。 */
  let lastBackfill = null
  const backfilledDays = new Set()

  /**
   * 回捞某一天：把磁盘上当天发生过的**所有会话、所有工作区**补进缓冲。
   * 这个函数是「跨工作区」能成立的前提 —— 实时事件只覆盖进程内有活动的会话。
   */
  async function backfillTarget(day, { force = false, skipLive = true, startIndex = 0, deadlineMs } = {}) {
    if (disposed) return lastBackfill
    const startedAt = Date.now()
    // 先置「进行中」：回捞是后台分批跑的，ping 必须能看出它在干什么
    lastBackfill = { day, running: true, sessions: 0, rows: 0, startedAt, nextIndex: startIndex }
    try {
      const sessionQuery = optionalService(ctx, 'sessionQuery')
      const result = await backfillDay({
        sessionQuery,
        buffer,
        day,
        includeSubagent: Boolean(config.includeSubagent),
        limit: 1000,
        redact: Boolean(config.redact),
        skipLive,
        startIndex,
        deadlineMs: deadlineMs || (skipLive ? 12000 : 45000),
        onProgress: async (partial) => {
          lastBackfill = { day, running: true, sessions: partial.sessions, rows: partial.rows, startedAt, nextIndex: partial.nextIndex }
          if (buffer.size() > 0) await flushNow()
        },
      })
      lastBackfill = { day, ...result, running: false, at: Date.now() }
      if (result.rows > 0) await flushNow()
    } catch (error) {
      lastBackfill = { day, running: false, done: true, error: String((error && error.message) || error), at: Date.now() }
    }
    return lastBackfill
  }

  // 回捞批次的续订定时器：必须由 effect 持有，否则插件卸载后它还会触发并写盘
  // （审计 P2-5：卸载 → 僵尸 timer → 写回 v1 的过期 state 快照 → backfillCursor 被清空）
  let backfillTimer = null
  let backfillDispose = null

  function scheduleBackfillBatch(day, delayMs = 3000) {
    if (backfillTimer) clearTimeout(backfillTimer)
    backfillTimer = setTimeout(() => {
      backfillTimer = null
      void backfillLoop(day)
    }, delayMs)
    if (backfillTimer && typeof backfillTimer.unref === 'function') backfillTimer.unref()
  }

  function releaseBackfillTimer() {
    if (backfillTimer) {
      clearTimeout(backfillTimer)
      backfillTimer = null
    }
    if (typeof backfillDispose === 'function') {
      try { backfillDispose() } catch { /* ignore */ }
      backfillDispose = null
    }
  }

  /**
   * 分批续补：每批 12 秒，跑到哪记到哪（state.backfillCursor），下一批接着来。
   * 为什么必须这样：165 个候选、每个 listEvents 就要几秒——一次性读完要几分钟，
   * 期间不能挡住启动，也不能让用户以为"没在跑"。
   */
  let backfilling = false

  async function backfillLoop(day, { force = false, skipLive = true } = {}) {
    if (!force && backfilledDays.has(day)) return lastBackfill
    // 互斥：tick（5 分钟）与续补（3 秒）会并发进来读同一个游标，
    // 导致同一批会话读两遍、游标可能回退（审计 P1-14）
    if (backfilling) return lastBackfill
    backfilling = true
    try {
      return await runBackfillLoop(day, { force, skipLive })
    } finally {
      backfilling = false
    }
  }

  async function runBackfillLoop(day, { force = false, skipLive = true } = {}) {
    const s = await getState()
    const cursor = s.backfillCursor && s.backfillCursor.day === day ? s.backfillCursor.nextIndex || 0 : 0
    const result = await backfillTarget(day, { force, skipLive, startIndex: cursor })

    if (result && result.done === false) {
      s.backfillCursor = { day, nextIndex: result.nextIndex || 0 }
      await writeState(dataDir, s)
      scheduleBackfillBatch(day, 3000)
    } else if (result) {
      s.backfillCursor = null
      if (!result.error) backfilledDays.add(day)
      await writeState(dataDir, s)
    }
    return result
  }

  async function runTick(reason) {
    if (disposed) return
    if (closing) return
    try {
      await flushNow()
      // 注入记账落盘（D3）：只在 tick/收口这种低频点写，绝不在每次组装提示词时写盘。
      // 记的是 **exposures**（被送进上下文的次数），不是 hits（2026-12-04 评审：
      // 两者混记时 hits 度量的是「插件开了多久」——本机 1,744 次 hits 全是同一条事实的注入计数）。
      if (pendingInjectRefs.size > 0) {
        const refs = [...pendingInjectRefs]
        pendingInjectRefs.clear()
        try {
          await bumpFactExposures(dataDir, refs, vaultDir)
        } catch {
          /* 记账失败不影响收口 */
        }
      }
      const s = await getState()
      const now = Date.now()
      const days = await listEventDays(dataDir)
      // 方案 B：只收「已经过完」的天（< 今天），跨过午夜后第一次 tick 就收昨天。
      // 不再有 closeAt —— 固定时刻会把当天提前封掉，还留下 23:50–24:00 的缝隙。
      const stamps = await eventDayStamps(dataDir)
      const settled = settledDays({
        now,
        daysWithEvents: days,
        closedDays: s.closedDays,
        dayStamps: stamps,
        closedStamps: s.closedStamps,
      })
      lastCatchUpDropped = settled.dropped
      lastRevisited = settled.revisited
      const targets = settled.days
      if (targets.length === 0) {
        s.lastTickAt = now
        await writeState(dataDir, s)
        return
      }
      closing = true
      try {
        await ensureVault(vaultDir)
        for (const day of targets.sort()) {
          // 收口前顺手推一批回捞（不 await：回捞是后台活，不该拖住收口）
          void backfillLoop(day)
          const result = await closeDay(closeArgs(day))
          if (result.closed) {
            // 台账只有一处写（lib/time.js applyCloseLedger）：closedDays 与 closedStamps 必须同写，
            // 缺 closedDays ⇒ 下一 tick 重收同一天；缺 closedStamps ⇒ 之后补进的事件永不重收。
            applyCloseLedger(s, {
              day,
              week: result.week,
              at: now,
              reason,
              stamp: stamps[day] || 0,
            })
            await writeState(dataDir, s)
          }
        }
        await refreshCorpus()
      } finally {
        closing = false
      }
    } catch (error) {
      lastError = String(error?.message || error).slice(0, 300)
    }
  }

  /* ---------- A 档打分（P2）：默认关，失败静默退回规则分 ---------- */

  /** 当前选中的模型；拿不到就返回 null。 */
  function currentModel() {
    try {
      const service = optionalService(ctx, 'agentDefaultModel')
      const selection = service && typeof service.currentSelection === 'function' ? service.currentSelection() : null
      return selection && selection.provider && selection.model ? selection : null
    } catch {
      return null
    }
  }

  /** 挑这次打分用哪个模型：配置里写死的 > 跟随当前选中。 */
  /**
   * 打分模型：**永远跟随当前选中的模型**（C3，2026-11-13 产品反哺）。
   *
   * 原来有 followModel + scoringModel 两个旋钮：单人自用产品里这是纯自维护成本，
   * 而且两个旋钮组合出「同一天两次收口结果不同」的可能，直接损伤「可审」这个唯一卖点。
   * 想换模型就在宿主里换当前模型。
   */
  function scoringTarget() {
    const selection = currentModel()
    if (selection) return { provider: selection.provider, model: selection.model }
    return null
  }

  /**
   * 生成一个 enhance 闭包：返回 [] 就等于"用规则分"。
   * 为什么做成工厂而不是固定闭包：`chronicle_close` 要支持**单次覆盖**档位。
   *
   * 失败必须留话：0.5.3 之前这里把所有异常都吞了，结果 scoring 写成 rule，
   * 外面完全看不出 LLM 档为什么没生效（2026-11-09 实测就踩了）。
   */
  let llmError = ''
  let llmNote = ''

  function makeEnhancer(mode) {
    return async function enhance({ turns, textByRef }) {
      if (String(mode || 'rule') !== 'llm') {
        llmError = ''
        return []
      }
      const llm = optionalService(ctx, 'llm')
      if (!llm || typeof llm.stream !== 'function') {
        llmError = 'llm 服务不可用'
        return []
      }
      const target = scoringTarget()
      if (!target) {
        llmError = '没有可用模型（解析不到当前选择）'
        return []
      }
      try {
        // 打分不需要深度思考：拿模型支持的最低档，把 token 留给正文。
        // （2026-11-09 实测：思考把预算吃满，正文一个字都没吐出来）
        let reasoningEffort
        try {
          const info = await llm.resolveModelInfo?.(target.provider, target.model)
          const efforts = info?.reasoning?.efforts || []
          if (efforts.length > 0) reasoningEffort = efforts[0].id
        } catch {
          reasoningEffort = undefined
        }

        // 超时必须**取消**调用，不是「不再等它」（2026-12-04 评审 P1）：
        // 原来只 race 不 abort，provider 挂起时 120 秒后收口退回规则分，但那条流还在跑、还在烧 token，
        // 下一个 tick 重试再起一条。signal 透传给 llm.stream，超时即停。
        const ms = Math.max(10, Number(config.llmTimeout) || 120) * 1000
        const entries = await withTimeoutAndAbort(
          (signal) =>
            scoreDayWithLlm({
              turns,
              textByRef: textByRef || buildTurnTextIndex(rows),
              // **原文索引**：核验根因要用全文，不能用纲要的头 300 字。
              // 2026-11-11 实测：纲要头的命中率 45%（低于 50% 阈值）⇒ 根因被误判「原文无据」；
              // 原文 1038 字里「手写知识命中时会把手册挡掉」写得清清楚楚。
              // 上一版 v2.2.2 改错了地方（close.js 里根本没有 scoreDayWithLlm 调用，
              // 替换静默失败），所以一直没生效。
              llm,
              provider: target.provider,
              model: target.model,
              // 预算按轮数给：8000 是写死的，42 轮时不够（实测输出被 maxTokens 截断，
              // 整天的内容全丢退回规则分）。每轮约需 150–250 token 输出 + 思考开销。
              maxTokens: Math.min(32000, 8000 + turns.length * 350),
              reasoningEffort,
              signal,
            }),
          ms,
          'llm 打分',
        )
        llmError = ''
        llmNote = entries.note || ''
        return entries
      } catch (error) {
        llmError = String((error && error.message) || error).slice(0, 300)
        llmNote = ''
        return []
      }
    }
  }

  const enhance = makeEnhancer(config.scoring)

  /** 供 closeDay 的调用点统一取参数。 */
  function closeArgs(day, mode) {
    return {
      dataDir,
      vaultDir,
      day,
      floor: config.importanceFloor,
      promptVersion: statePromptVersion(),
      gitCommit: Boolean(config.gitCommit),
      entityRule: String(config.entityRule || 'on-hit'),
      entityMinScore: Number(config.entityMinScore) || 4,
      enhance: mode ? makeEnhancer(mode) : enhance,
    }
  }

  function statePromptVersion() {
    return (state && state.promptVersion) || 'v1'
  }

  /* ---------- 采集：订阅 session/event ---------- */
  ctx.effect(() =>
    ctx.on('session/event', (session, event) => {
      try {
        if (!config.includeSubagent) {
          const origin = session?.header?.origin
          if (origin === 'subagent') return
        }
        const prepared = prepareRow(session, event, config.redact)
        if (!prepared) return
        if (disposed) return
        buffer.push(prepared.day, prepared.row)
        if (buffer.size() >= FLUSH_EVENTS) void flushNow()
      } catch (error) {
        lastError = String(error?.message || error).slice(0, 300)
      }
    }),
  )

  /* ---------- 落盘：宿主 flush 时顺手刷一次（这是被 await 的持久化点） ---------- */
  ctx.effect(() =>
    ctx.on('session/flush', async () => {
      try {
        await flushNow()
      } catch {
        /* 不阻断宿主的持久化检查点 */
      }
    }),
  )

  // 定时器走可选服务：v0.2.0 曾在未 inject 的情况下直接读 ctx.timer，
  // 触发 TypeError 导致整个插件加载失败（工具全部消失）。
  //
  // 用 ctx.inject 而不是一次性 ctx.get（审计 P2-6）：服务晚到时能自愈。
  // 拿不到就退化为"只在启动时跑一次 tick"，插件仍然可用。
  ctx.effect(() => {
    // 两种语义下都要正确（审计 P2-14）：
    //   a) cordis 会把回调的返回值也登记成 effect ⇒ 下面 cleanup 会被调一次
    //   b) 若不登记 ⇒ 只能由我们调
    // 分不清是哪种，所以 cleanup 做成**幂等**：调用两次只是什么都不做。
    // 宿主的 cordis 是打包过的，查不到 inject 的确切语义，不靠猜。
    let cleanup = null
    const stopped = { done: false }
    const onServiceLost = ctx.inject(['timer'], (injected) => {
      const service = injected.get('timer')
      if (!service || typeof service.interval !== 'function') return
      const stops = [
        service.interval(() => void flushNow(), FLUSH_MS),
        service.interval(() => void runTick('interval'), Math.max(1, config.tickMinutes) * 60_000),
      ]
      cleanup = () => {
        if (stopped.done) return
        stopped.done = true
        for (const stop of stops) {
          try {
            stop()
          } catch {
            /* 释放失败不影响卸载 */
          }
        }
        releaseBackfillTimer()
        void flushNow()
      }
      return cleanup
    })
    return () => {
      // 先释放 inject 注册；若它自己会调回调返回值，cleanup 已跑过（幂等保护）
      try {
        if (typeof onServiceLost === 'function') onServiceLost()
        else if (onServiceLost && typeof onServiceLost.dispose === 'function') onServiceLost.dispose()
      } catch {
        /* 卸载路径不抛 */
      }
      // 兜底：万一宿主没登记回调的返回值
      try {
        cleanup?.()
      } catch {
        /* 同上 */
      }
    }
  })

  /* ---------- 工具面 ---------- */
  ctx.effect(() =>
    ctx.tools.register({
      name: 'chronicle_ping',
      description:
        '起居注（dsh-chronicle）自检：返回实现阶段、版本、数据目录与产物目录、关键配置、' +
        '宿主服务就绪情况，以及缓冲与收口进度。不读写任何文件。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output: {
        schema: TOOL_SCHEMAS.chronicle_ping,
        render(_args, value) {
          const s = value.services || {}
          const marks = Object.entries(s)
            .map(([k, ok]) => `${k}${ok ? '✓' : '✗'}`)
            .join(' ')
          return [
            {
              type: 'text',
              text:
                `dsh-chronicle ${value.phase} v${value.version}\n` +
                `数据 ${value.dataDir}\n产物 ${value.vaultDir}\n` +
                `收口 次日首次启动收昨天（跨过午夜）· 门槛 ★${value.floor} · git 提交 ${value.gitCommit ? '开' : '关'}\n` +
                `打分 ${value.scoring}${value.scoringTarget ? `（${value.scoringTarget}）` : '（无可用模型）'}\n` +
                `面板 API ${value.routes && value.routes.ok ? `已注册 ${value.routes.disposers} 条` : `未注册（${(value.routes && value.routes.reason) || '无 webServer'}）`}\n` +
                `回捞 ${renderBackfill(value.backfill)}\n` +
                (value.llmError ? `⚠️ LLM 上次失败：${value.llmError}\n` : '') +
                (Array.isArray(value.revisited) && value.revisited.length > 0 ? `重收 ${value.revisited.join('、')}（收口后回捞补进了新事件）\n` : '') +
                `状态 上次收口 ${value.lastClosedDay || '（还没收过）'} · 缓冲 ${value.buffered} 条 · 今日 ${value.eventsToday} 条\n` +
                (Number(value.keepDays) > 0 ? `保留 events ${value.keepDays} 天（已清 ${value.pruned || 0} 天）\n` : '') +
                `服务 ${marks}`,
            },
          ]
        },
      },
      async execute() {
        const s = await getState()
        const today = dayKey(Date.now())
        let eventsToday = 0
        try {
          const read = await readEvents(dataDir, today)
          eventsToday = read.rows.length
        } catch {
          eventsToday = -1
        }
        return {
          phase: PHASE,
          version: VERSION,
          dataDir,
          vaultDir,
          closeMode: 'next-day',
          revisited: lastRevisited.slice(0, 10),
          floor: config.importanceFloor,
          scoring: String(config.scoring || 'rule'),
          routes: routeReport,
          backfill: lastBackfill || {},
          llmError: llmError || '',
          scoringTarget: (() => {
            const target = scoringTarget()
            return target ? `${target.provider}/${target.model}` : ''
          })(),
          gitCommit: Boolean(config.gitCommit),
          weekFile: Boolean(config.weekFile),
          keepDays: Number(config.keepDays) || 0,
          pruned: Array.isArray(s.prunedDays) ? s.prunedDays.length : 0,
          lastClosedDay: s.lastClosedDay || '',
          buffered: buffer.size(),
          eventsToday,
          lastError: lastError || '',
          catchUpDropped: lastCatchUpDropped.slice(0, 10).join(','),
          services: probeServices(ctx),
        }
      },
    }),
  )

  ctx.effect(() =>
    ctx.tools.register({
      name: 'chronicle_close',
      description:
        '立刻收口某一天（默认今天）：读当天事件 → 纲要 → 打分 → 写周文件（可选 git commit）。' +
        'scoring 可单次覆盖打分档位（rule/llm），dryRun=true 只预览不写文件。用于手动补跑与调试，正常情况由定时器自动完成。',
      parameters: {
        type: 'object',
        properties: {
          day: { type: 'string', description: 'YYYY-MM-DD，默认今天（本地时区）' },
          dryRun: { type: 'boolean', description: '只预览，不写文件' },
          scoring: {
            type: 'string',
            description: '单次覆盖打分档位：rule = 纯规则；llm = 让当前模型整理一天。省略则跟随插件配置。',
          },
        },
        additionalProperties: false,
      },
      output: {
        schema: TOOL_SCHEMAS.chronicle_close,
        render(_args, value) {
          if (value.dryRun) {
            const top = (value.top || [])
              .map((t) => `★${t.importance} ${t.title}`)
              .join('\n')
            return [
              {
                type: 'text',
                text: `预览 ${value.day}：${value.stats?.turns ?? 0} 轮 / ${value.stats?.sessions ?? 0} 会话\n${top || '（没有可记录的轮次）'}`,
              },
            ]
          }
          if (!value.closed) {
            const text =
              value.reason === 'no-events'
                ? `${value.day} 没有任何会话活动，没有可收口的内容（已回捞，磁盘上也没有这一天的事件）。`
                : `未收口：${value.reason || '未知原因'}（${value.day || '?'}）`
            return [{ type: 'text', text }]
          }
          const git = value.git ? (value.git.committed ? ' · 已 git commit' : ` · git: ${value.git.reason || 'skipped'}`) : ''
          const graph = value.graph ? ` · 图 ${value.graph.entities} 实体 / ${value.graph.edges} 边` : ''
          const failed = value.llmError ? `\n⚠️ LLM 档没生效，已退回规则分：${value.llmError}` : ''
          const noted = value.llmNote ? `（${value.llmNote}）` : ''
          return [
            {
              type: 'text',
              text:
                `已收口 ${value.day} → ${value.week}（${value.entries} 条，本周合并 ${value.daysIncluded} 天，打分 ${value.scoring}${noted}）\n` +
                `文件 ${value.path}${graph}${git}${failed}` +
                // 结构退化了必须喊出来：静默降级比报错更危险
                (Array.isArray(value.warnings) && value.warnings.length > 0
                  ? `\n⚠ 结构自检：\n${value.warnings.map((line) => '  · ' + line).join('\n')}`
                  : ''),
            },
          ]
        },
      },
      async execute(args) {
        const day = typeof args?.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.day) ? args.day : dayKey(Date.now())
        const mode = args?.scoring === 'llm' ? 'llm' : args?.scoring === 'rule' ? 'rule' : undefined
        if (args?.dryRun) {
          const preview = await previewDay({ dataDir, day })
          return { dryRun: true, ...preview, scoringRequested: mode || String(config.scoring || 'rule') }
        }
        const s = await getState()
        // 手动收口走深度回捞：连正在运行的会话也读一遍（实时流只覆盖插件加载之后的部分）
        await backfillLoop(day, { force: true, skipLive: false })
        const result = await closeDay(closeArgs(day, mode))
        if (result.closed) {
          // 先把缓冲写出去，再量事件文件 mtime —— 否则记下的戳不包含刚缓冲的行，
          // 下次 tick 会把这一天当「事件又变了」反复重收。
          await flushNow()
          const stamps = await eventDayStamps(dataDir)
          // 与定时器路径共用同一处台账（审计 P0-2：手动路径漏写 closedStamps，
          // 导致这一天之后新增的事件永久进不了产物）
          applyCloseLedger(s, {
            day,
            week: result.week,
            at: Date.now(),
            reason: 'manual',
            stamp: stamps[day] || 0,
          })
          await writeState(dataDir, s)
          await refreshCorpus()
        }
        return {
          ...result,
          llmError: mode === 'llm' && result.scoring !== 'llm' ? llmError || '未知原因' : '',
          llmNote: mode === 'llm' && result.scoring === 'llm' ? llmNote : '',
        }
      },
    }),
  )

  ctx.effect(() =>
    ctx.tools.register({
      name: 'chronicle_doctor',
      description:
        '起居注日志体检：报出某天的事件行数、重复键、坏行、类型分布、轮次数、思考污染痕迹，' +
        '以及周文件是否已生成。只读，不改任何文件。日志"看着有但其实不对"时先跑它。',
      parameters: {
        type: 'object',
        properties: { day: { type: 'string', description: 'YYYY-MM-DD，默认今天（本地时区）' } },
        additionalProperties: false,
      },
      output: {
        schema: TOOL_SCHEMAS.chronicle_doctor,
        render(_args, value) {
          return [{ type: 'text', text: formatDiagnosis(value) }]
        },
      },
      async execute(args) {
        const day = typeof args?.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.day) ? args.day : dayKey(Date.now())
        return diagnose({ dataDir, vaultDir, day })
      },
    }),
  )

  /* ---------- P3：检索语料缓存 + 常驻一行注入 ---------- */

  let corpus = { entries: [], edges: [], loadedAt: 0 }
  let injectText = ''
  // 当前注入行对应的证据 ref + 待记账集合。
  // 为什么要在注入侧记账（2026-11-13 产品反哺 D3）：hits 原来只来自 chronicle_search，
  // 全期 3 次 ⇒ 「注入到底有没有用」永远不可测。现在「被注入过」也进 hits（按 tick 窗口去重）。
  let injectRefs = []
  const pendingInjectRefs = new Set()

  async function refreshCorpus() {
    try {
      const entries = await loadEntries(dataDir)
      const edges = await loadEdges(dataDir)
      corpus = { entries, edges, loadedAt: Date.now() }
      injectRefs = []
      injectText = config.injectLine
        ? buildInjectLine({
            entries,
            facts: await readFacts(dataDir),
            // 预算单位统一为**字符**（2026-11-13 审计 P1-6：原来乘 2 变成 160，
            // 而 disclosure 写的是 80；Schema 又写成 token —— 三套口径）
            budgetChars: Math.max(20, config.injectBudget),
            // 过期的事实不再注入（默认 30 天；复现过按最后一次复现续期）
            ttlDays: Math.max(0, Number(config.injectTtlDays) || 0),
            // 让注入行与「最近在做的事」相关：取语料里最新条目的项目
            // （规则档从 2026-12-04 起也写 project = 工作区名，这里不再是空串）
            focusProject: entries.length > 0 ? String(entries[entries.length - 1].project || '') : '',
            onPick: (fact) => {
              injectRefs = Array.isArray(fact.evidence) ? fact.evidence.slice(0, 4) : []
            },
          })
        : ''
    } catch {
      /* 语料读失败就让注入为空，不打扰会话 */
    }
    return corpus
  }

  async function getCorpus(maxAgeMs = 60_000) {
    if (Date.now() - corpus.loadedAt > maxAgeMs) await refreshCorpus()
    return corpus
  }

  // 常驻注入：只有一行，且当天没记录时是空串（连这一行都不出现）。
  // 用 ctx.inject 而不是一次性 ctx.get（审计 P2-19）：systemPrompt 晚到时能自愈。
  if (typeof ctx.inject === 'function') {
    ctx.effect(() =>
      ctx.inject(['systemPrompt'], (injected) => {
        const service = injected.get('systemPrompt')
        if (!service || typeof service.context !== 'function') return
        return service.context({
          name: 'chronicle-hint',
          order: 900,
          // 每次组装提示词都记一次「这条被注入过」（Set 去重，tick 时统一落盘）
          text: () => {
            if (injectText) for (const ref of injectRefs) pendingInjectRefs.add(ref)
            return injectText
          },
        })
      }),
    )
  } else {
    const systemPrompt = optionalService(ctx, 'systemPrompt')
    if (systemPrompt && typeof systemPrompt.context === 'function') {
      ctx.effect(() =>
        systemPrompt.context({
          name: 'chronicle-hint',
          order: 900,
          text: () => injectText,
        }),
      )
    }
  }

  // 只读 API：面板与工具共用同一后端（同一函数，不分叉）
  //
  // 时序坑（0.5.2 之前）：apply() 里 `ctx.get('webServer')` 在插件挂载那一刻是 undefined——
  // 资源树是异步加载的，webserver 比插件晚就绪。于是整段注册被 if 静默跳过，
  // 外部只看到面板 404（`chronicle_ping` 报 webServer-unavailable 才定位到）。
  // 正确做法：`ctx.inject(['webServer'], cb)` —— 服务已在就立即回调，否则等服务出现再回调。
  const routeReport = { ok: false, reason: 'not-run', attempts: [], disposers: 0 }
  const api = createChronicleApi({
    // 走 60 秒 TTL：原来传 0 让 TTL 恒失效 ⇒ 每个面板请求都全量重读语料
    // （2026-11-13 审计 P2；面板一次开图会连发 3 个请求）
    loadCorpus: () => getCorpus(),
    neighborsOf: (name) => neighborsOf(dataDir, name),
    // 面板的「事实 / 线索 / 图谱」三个视图直读对应索引
    readFacts: () => readFacts(dataDir),
    readArcs: () => readArcs(dataDir),
    // 图上既要有文件，也要有「想出来的东西」：把事实节点挂进来
    // 面板要显示「丢了多少事件」，这是记忆完整度的唯一指标
    readState: () => readState(dataDir),
    // 界面语言下发给面板（auto / zh / en）
    uiLocale: () => String(config.uiLocale || 'auto'),
    // 面板文案表（locale/*.json）：client 可覆盖内联表；读不到保持空表
    readLocale: async () => {
      try {
        const read = async (name) => JSON.parse(await readMaybe(new URL(`./locale/${name}.json`, import.meta.url)))
        return { zh: await read('zh'), en: await read('en') }
      } catch {
        return { zh: {}, en: {} }
      }
    },
    buildViz,
    loadGraph: async (limit) => {
      const base = await loadGraph(dataDir, { limit })
      return attachFactNodes(base, await readFacts(dataDir))
    },
  })

  function startRoutes(webServer) {
    // 幂等：ctx.inject 可能因为服务重新发布而回调第二次，
    // 再注册一遍会撞「Duplicate (kind, path)」并把 ok 覆写成 false
    // （2026-11-09 实测：状态显示「未注册（registered）」）。
    if (routeReport.ok) return () => {}
    // panel=false 时**不注册**任何路由（2026-12-04 评审 P1）：这个键原来全包无人消费，
    // 用户为了隐私把它关掉，路由照开。现在 ping 会报 reason=panel-disabled。
    if (config.panel === false) {
      routeReport.reason = 'panel-disabled'
      routeReport.ok = false
      return () => {}
    }
    if (!webServer || typeof webServer.register !== 'function') {
      routeReport.reason = 'webServer-invalid'
      routeReport.ok = false
      return () => {}
    }
    const { disposers } = registerChronicleRoutes(webServer, api, routeReport, {
      guardMode: String(config.panelGuard || 'loopback') === 'off' ? 'off' : 'loopback',
    })
    if (routeReport.ok) routeReport.reason = 'registered'
    return () => {
      for (const dispose of disposers) {
        try {
          if (typeof dispose === 'function') dispose()
        } catch {
          /* ignore */
        }
      }
      // 必须复位：ctx.inject 的回调会在服务变化时被卸载并重跑。
      // 不复位的话守卫会挡掉重新注册 → 面板永久 404，而 ping 仍报"已注册 N 条"。
      routeReport.ok = false
      routeReport.reason = 'disposed'
    }
  }

  if (typeof ctx.inject === 'function') {
    // 服务就绪即注册；插件重载时 inject 会重跑，旧 disposer 由 ctx.effect 释放
    ctx.effect(() => ctx.inject(['webServer'], (injected) => startRoutes(injected.get('webServer'))))
  } else {
    const webServer = optionalService(ctx, 'webServer')
    if (webServer) ctx.effect(() => startRoutes(webServer))
    else {
      routeReport.reason = 'webServer-unavailable'
      routeReport.ok = false
    }
  }

  // 第三道保险：万一这个宿主版本没有 ctx.inject，或者 inject 没触发，
  // 三次延迟重试把注册补上。失败也只会停在 reason 里，不会影响其它功能。
  //
  // 2026-11-13 审计 P1-8：这个定时器与它补注册出来的路由原来都在 effect 之外 ——
  // 卸载后重试照跑、路由照注册，等于插件"卸载了还在挂路由"。
  // 现在定时器与补注册的 disposer 都收进同一个 effect。
  let routeRetries = 0
  let retryTimer = null
  const routeCleanups = []
  ctx.effect(() => () => {
    if (retryTimer) {
      clearTimeout(retryTimer)
      retryTimer = null
    }
    for (const cleanup of routeCleanups.splice(0)) {
      try {
        if (typeof cleanup === 'function') cleanup()
      } catch {
        /* 卸载路径不抛 */
      }
    }
  })
  function retryRoutes() {
    if (disposed) return
    if (routeReport.ok || routeRetries >= 3) return
    routeRetries += 1
    const webServer = optionalService(ctx, 'webServer')
    if (webServer && typeof webServer.register === 'function') {
      try {
        const cleanup = startRoutes(webServer)
        if (typeof cleanup === 'function') routeCleanups.push(cleanup)
      } catch {
        /* ignore */
      }
      return
    }
    retryTimer = setTimeout(retryRoutes, 1000 * routeRetries * 3)
    if (retryTimer && typeof retryTimer.unref === 'function') retryTimer.unref()
  }
  retryRoutes()

  /* ---------- 三个按需工具（正文永远靠取，不塞上下文） ---------- */

  ctx.effect(() =>
    ctx.tools.register({
      name: 'chronicle_today',
      description: '起居注：取某一天（默认今天）的记录，按重要度降序。用于回答「我今天到底做了什么」。',
      parameters: {
        type: 'object',
        properties: {
          day: { type: 'string', description: 'YYYY-MM-DD，默认今天（本地时区）' },
          limit: { type: 'number', description: '最多返回几条，默认 20' },
        },
        additionalProperties: false,
      },
      output: {
        schema: TOOL_SCHEMAS.chronicle_today,
        render(_args, value) {
          if (!value.entries || value.entries.length === 0) {
            return [{ type: 'text', text: `${value.day} 没有记录（还没收口，或那天没干活）。` }]
          }
          const lines = value.entries.map((e) => `★${e.importance} ${e.title} · \`${e.ref}\``)
          return [{ type: 'text', text: `${value.day} · ${value.total} 条\n${lines.join('\n')}` }]
        },
      },
      async execute(args) {
        const day = typeof args?.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.day) ? args.day : dayKey(Date.now())
        const limit = Math.max(1, Math.min(100, Number(args?.limit) || 20))
        const { entries } = await getCorpus(0)
        const mine = entries
          .filter((entry) => String(entry.day) === day)
          .sort((a, b) => (b.importance || 1) - (a.importance || 1))
        return { day, total: mine.length, entries: mine.slice(0, limit) }
      },
    }),
  )

  ctx.effect(() =>
    ctx.tools.register({
      name: 'chronicle_search',
      description:
        '起居注：跨天检索自己的记录。命中靠「实体精确匹配 + 图 2 跳扩散 + 重要度 + 60 天半衰期」，' +
        '返回带分数的条目与证据 ref。问「上次那个坑」「之前定过什么」时用它。',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: '关键词、实体名、或一句人话' },
          limit: { type: 'number', description: '最多返回几条，默认 8' },
        },
        required: ['query'],
        additionalProperties: false,
      },
      output: {
        schema: TOOL_SCHEMAS.chronicle_search,
        render(_args, value) {
          if (!value.results || value.results.length === 0) {
            return [{ type: 'text', text: `没命中「${value.query}」。` }]
          }
          const lines = value.results.map(
            (r) => `★${r.importance} ${r.title} · ${r.score} 分 · \`${r.ref}\`\n  ${r.claim || ''}`,
          )
          return [{ type: 'text', text: `${value.results.length} 条命中「${value.query}」\n${lines.join('\n')}` }]
        },
      },
      async execute(args) {
        const query = String(args?.query || '').trim()
        const limit = Math.max(1, Math.min(50, Number(args?.limit) || 8))
        if (!query) return { query, results: [] }
        const { entries, edges } = await getCorpus()
        const results = searchEntries(entries, query, { edges, limit })
        // 命中即记账：这是判断"这套东西到底有没有用"的唯一指标
        if (results.length > 0) {
          try {
            await bumpFactHits(dataDir, results.map((item) => item.ref), vaultDir)
            // 记实体命中：entityRule=on-hit 时这是建页的唯一依据（审计 P1-1）
            const hitNames = new Set()
            for (const item of results) {
              for (const name of item.entities || []) hitNames.add(String(name))
              for (const file of item.files || []) hitNames.add(String(file).split(/[\\/]/).pop())
            }
            await bumpEntityHits(dataDir, [...hitNames])
          } catch {
            /* 记账失败不影响检索 */
          }
        }
        return { query, results }
      },
    }),
  )

  ctx.effect(() =>
    ctx.tools.register({
      name: 'chronicle_related',
      description:
        '起居注：给一个实体（项目名 / 文件名 / 插件名），返回它的图邻居与相关记录。' +
        '用于「这东西还牵扯到什么」这种关联问题。',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '实体名' },
          limit: { type: 'number', description: '相关记录最多几条，默认 8' },
        },
        required: ['name'],
        additionalProperties: false,
      },
      output: {
        schema: TOOL_SCHEMAS.chronicle_related,
        render(_args, value) {
          const neighbors = (value.neighbors || []).map((n) => `${n.name}(${n.weight})`).join(' ')
          const lines = (value.entries || []).map((e) => `★${e.importance} ${e.title} · \`${e.ref}\``)
          return [
            {
              type: 'text',
              text:
                `${value.name}：邻居 ${value.neighbors?.length || 0} 个${neighbors ? ` — ${neighbors}` : ''}\n` +
                (lines.length ? lines.join('\n') : '（没有直接提到它的记录）'),
            },
          ]
        },
      },
      async execute(args) {
        const name = String(args?.name || '').trim()
        const limit = Math.max(1, Math.min(50, Number(args?.limit) || 8))
        if (!name) return { name, neighbors: [], entries: [] }
        const neighbors = await neighborsOf(dataDir, name)
        const { entries } = await getCorpus()
        const key = name.toLowerCase()
        const related = entries
          .filter((entry) => (entry.entities || []).some((entity) => String(entity).toLowerCase() === key))
          .sort((a, b) => (b.importance || 1) - (a.importance || 1))
          .slice(0, limit)
        return { name, neighbors: neighbors.slice(0, 8), entries: related }
      },
    }),
  )

  /* ---------- 事实层工具（P5/P6）：读事实、查该复核的、导出规则 ---------- */

  ctx.effect(() =>
    ctx.tools.register({
      name: 'chronicle_facts',
      description:
        '起居注事实库：列出不随日期过期的结论。可按 kind（decision/convention/pitfall/rejected/question）与项目过滤，' +
        '返回 title/status/hits 与条目 id。想读全文直接看 vault/facts/<id>.md（面板「事实」页也能展开）。',
      parameters: {
        type: 'object',
        properties: {
          kind: { type: 'string', description: 'decision | convention | pitfall | rejected | question' },
          project: { type: 'string', description: '项目名过滤' },
          q: { type: 'string', description: '关键词过滤（标题/结论/依据）' },
          scope: { type: 'string', description: 'general = 只看工作台账；tool-self = 只看工具自身笔记；省略 = 全部' },
          limit: { type: 'number', description: '最多几条，默认 20' },
        },
        additionalProperties: false,
      },
      output: {
        schema: TOOL_SCHEMAS.chronicle_facts,
        render(_args, value) {
          if (!value.facts || value.facts.length === 0) return [{ type: 'text', text: '事实库还是空的（先收口一次）' }]
          const lines = value.facts.map(
            (fact) => `- [${fact.kind}] ${fact.title} · ${fact.project} · ${fact.status} · 命中${fact.hits || 0} · \`${fact.id}\``,
          )
          return [{ type: 'text', text: `事实 ${value.total} 条（显示 ${value.facts.length}）\n${lines.join('\n')}` }]
        },
      },
      async execute(args) {
        const facts = await readFacts(dataDir)
        const kind = typeof args?.kind === 'string' ? args.kind : ''
        const project = typeof args?.project === 'string' ? args.project : ''
        const q = String(args?.q || '').trim().toLowerCase()
        const scope = typeof args?.scope === 'string' ? args.scope : ''
        const limit = Math.max(1, Math.min(100, Number(args?.limit) || 20))
        const filtered = facts.filter((fact) => {
          if (kind && fact.kind !== kind) return false
          if (project && String(fact.project) !== project) return false
          if (scope && String(fact.scope || 'general') !== scope) return false
          if (q) {
            const hay = [fact.title, fact.statement, fact.rationale, fact.detector].filter(Boolean).join(' ').toLowerCase()
            if (!hay.includes(q)) return false
          }
          return true
        })
        return { total: filtered.length, facts: filtered.slice(0, limit) }
      },
    }),
  )

  ctx.effect(() =>
    ctx.tools.register({
      name: 'chronicle_review',
      description:
        '起居注：列出**该复核的旧结论**——单次得出且超过两周未复现的，或带「何时重评」条件的。' +
        '用于定期检查台账条目是否过期。',
      parameters: {
        type: 'object',
        properties: {
          olderThanDays: { type: 'number', description: '多少天算旧，默认 14' },
          limit: { type: 'number', description: '最多几条，默认 8' },
        },
        additionalProperties: false,
      },
      output: {
        schema: TOOL_SCHEMAS.chronicle_review,
        render(_args, value) {
          if (!value.candidates || value.candidates.length === 0) {
            return [{ type: 'text', text: '没有该复核的条目：要么都很新，要么都已被复现验证过。' }]
          }
          const lines = value.candidates.map(
            (item) => `- [${item.kind}] ${item.title}（${item.project} · ${item.bornOn}）—— ${item.reason}`,
          )
          return [{ type: 'text', text: `该复核 ${value.candidates.length} 条\n${lines.join('\n')}` }]
        },
      },
      async execute(args) {
        const facts = await readFacts(dataDir)
        const candidates = reviewCandidates(facts, {
          olderThanDays: Math.max(1, Number(args?.olderThanDays) || 14),
          limit: Math.max(1, Math.min(50, Number(args?.limit) || 8)),
        })
        return { candidates }
      },
    }),
  )

  ctx.effect(() =>
    ctx.tools.register({
      name: 'chronicle_export_rules',
      description:
        '起居注：把「约定」「决策的失效条件」「坑的判别信号」导出成一段 Markdown 规则，' +
        '可直接粘进 AGENTS.md 或技能文件。write=true 时同时写进 vault/AGENTS.generated.md。',
      parameters: {
        type: 'object',
        properties: {
          write: { type: 'boolean', description: '是否落盘到 vault/AGENTS.generated.md' },
          // 2026-12-04 评审：execute 一直在读 args.project，但参数没声明（additionalProperties:false）
          // ⇒ README 承诺的「按项目导出」从工具侧永远不可达
          project: { type: 'string', description: '只导出某个项目的规则；留空 = 全部' },
        },
        additionalProperties: false,
      },
      output: {
        schema: TOOL_SCHEMAS.chronicle_export_rules,
        render(_args, value) {
          const delta = value.first
            ? '首次导出（无基线可比）'
            : `相对上次：+${value.addedCount ?? 0} / -${value.removedCount ?? 0} 条`
          const head = value.path
            ? `已写出 ${value.lines} 行规则 → ${value.path} · ${delta}`
            : `规则导出（未落盘）· ${delta}`
          const changes =
            (Array.isArray(value.added) && value.added.length > 0 ? `\n新增：\n${value.added.map((l) => '  ' + l).join('\n')}` : '') +
            (Array.isArray(value.removed) && value.removed.length > 0 ? `\n移除：\n${value.removed.map((l) => '  ' + l).join('\n')}` : '')
          return [{ type: 'text', text: `${head}${changes}\n\n${value.markdown}` }]
        },
      },
      async execute(args) {
        const facts = await readFacts(dataDir)
        const generatedAt = dayKey(Date.now())
        const markdown = renderRulesMarkdown(facts, {
          generatedAt,
          project: typeof args?.project === 'string' ? args.project.trim() : '',
        })
        let path = ''
        // write 默认关（opt-in）：工具描述写的就是「write=true 时落盘」，
        // 默认值必须与描述一致；否则一次纯查询会顺手改写 AGENTS.generated.md
        // 并被下次收口的 `git add -A` 一起提交（2026-11-13 审计 P2）。
        if (args?.write === true) {
          path = join(vaultDir, 'AGENTS.generated.md')
          await writeAtomic(path, markdown)
        }
        // D1（2026-11-13 产品反哺）：导出要能看见「这次比上次多了/少了什么」。
        // 基线放在 dataDir（私有数据，不进 git、不随 vault 一起提交），无论是否落盘都更新。
        let diff = { added: [], removed: [], first: true }
        try {
          const basePath = join(dataDir, 'exports', 'rules-last.md')
          const previous = (await readMaybe(basePath)) || ''
          diff = diffExport(previous, markdown)
          // 首次没有基线：不把「全新增」当成 diff 刷屏，只报 first
          if (diff.first) diff.added = []
          await ensureDir(join(dataDir, 'exports'))
          await writeAtomic(basePath, markdown)
        } catch {
          /* 基线写失败不影响导出本身 */
        }
        return {
          markdown,
          path,
          lines: markdown.split('\n').length,
          addedCount: diff.added.length,
          removedCount: diff.removed.length,
          first: diff.first,
          added: diff.added.slice(0, 8),
          removed: diff.removed.slice(0, 8),
        }
      },
    }),
  )

  /* ---------- 取证：一个决定 → 它当时的证据（2026-12-04 评审 §6.1） ---------- */

  /**
   * 决定 → 证据链。这是「本插件唯一无法被记忆层/可观测层替代的动作」：
   * 记忆层只有结论、trace 层没有「人为什么这么定」，ADR 靠手写。
   * 这里把三者接起来：事实（结论/为什么/判别信号）+ 原始轮次（可回源）+ 该轮之后的工具调用。
   */
  ctx.effect(() =>
    ctx.tools.register({
      name: 'chronicle_why',
      description:
        '起居注取证：给一个决定（事实 id 或标题片段）或某一天，返回「决定了什么 / 为什么 / 被否方案 / 判别信号 / 证据链（原文轮次 + 该轮之后的工具调用）」以及证据是否还能回源。只读。',
      parameters: {
        type: 'object',
        properties: {
          decision: { type: 'string', description: '事实 id（如 decision-插件命名起居注）或标题片段' },
          day: { type: 'string', description: 'YYYY-MM-DD：不给 decision 时列这一天的条目证据' },
          limit: { type: 'number', description: '最多返回几条证据，默认 6' },
        },
        additionalProperties: false,
      },
      output: {
        schema: TOOL_SCHEMAS.chronicle_why,
        render(_args, value) {
          if (!value.found) return [{ type: 'text', text: `${value.day || value.query}：${value.note}` }]
          const fact = value.fact || {}
          if (!fact.title) {
            // 按天取证：没有具体决定，列当天证据
            const head = `${value.day}：${value.evidence.length} 条证据`
            const lines = [head]
            for (const item of value.evidence) {
              lines.push(`- ${item.day || ''} · ${item.title}${item.claim ? ` — ${item.claim}` : ''} · \`${item.ref}\``)
            }
            return [{ type: 'text', text: lines.join('\n') }]
          }
          const lines = [`${fact.kind} · ${fact.status} · ${fact.project} · ${fact.bornOn}`, `# ${fact.title}`]
          if (fact.statement) lines.push(`结论：${fact.statement}`)
          if (fact.rationale) lines.push(`为什么：${fact.rationale}`)
          if (fact.detector) lines.push(`判别信号：${fact.detector}`)
          if (fact.expiresWhen) lines.push(`何时重评：${fact.expiresWhen}`)
          lines.push(`工作区：${(fact.workspaces || []).join(' · ') || fact.project}`)
          if (value.evidence.length === 0) lines.push('（没有可回源的证据轮次）')
          for (const item of value.evidence) {
            lines.push(
              `- ${item.day} · ${item.title}` +
                (item.claim ? ` — ${item.claim}` : '') +
                ` · \`${item.ref}\`` +
                (item.tools && item.tools.length > 0 ? ` · 工具：${item.tools.map((t) => t.tool + (t.target ? `(${t.target})` : '')).join(', ')}` : ''),
            )
          }
          if (value.missing.length > 0) lines.push(`⚠ 回不到源：${value.missing.join('、')}`)
          return [{ type: 'text', text: lines.join('\n') }]
        },
      },
      async execute(args) {
        const query = String(args?.decision || '').trim()
        const day = /^\d{4}-\d{2}-\d{2}$/.test(String(args?.day || '')) ? String(args.day) : ''
        if (!query && !day) throw new Error('需要 decision 或 day')
        const limit = Math.max(1, Math.min(20, Number(args?.limit) || 6))
        const facts = await readFacts(dataDir)
        const fact = query ? facts.find((item) => item.id === query) || facts.find((item) => String(item.title).includes(query)) : null
        const entries = await loadEntries(dataDir)
        if (query && !fact) {
          return { found: false, query, day, evidence: [], missing: [], note: '没有匹配的事实（先用 chronicle_facts 列出来）' }
        }

        const refs = fact ? (fact.evidence || []).slice(0, limit) : []
        const byRef = new Map(entries.map((entry) => [entry.ref, entry]))
        // 证据 ref → 天：优先事实的 timeline（它按天记过），其次语料条目
        const refDay = new Map((fact?.timeline || []).map((item) => [item.ref, item.day]))
        const evidence = []
        const missing = []
        for (const ref of refs) {
          const entry = byRef.get(ref)
          let dayOfRef = entry ? entry.day : refDay.get(ref) || fact.bornOn || ''
          let title = entry ? entry.title : ''
          let claim = entry ? entry.claim || '' : ''
          if (!entry && dayOfRef) {
            // 语料镜像里没有（那一周的 index.json 被清掉/还没生成）⇒ 直接从事件流取回原文轮次
            try {
              const { rows } = await readEvents(dataDir, dayOfRef)
              const seq = Number(String(ref).split('#')[1]) || 0
              const sid = String(ref).split('#')[0]
              const row = rows.find((item) => item.sid === sid && Number(item.seq) === seq)
              if (row) {
                title = String(row.text || '').replace(/\s+/g, ' ').slice(0, 48) || `（${row.kind} 事件）`
                claim = String(row.text || '').slice(0, 120)
              }
            } catch {
              /* 读不到就按缺失处理 */
            }
          }
          if (!title && !dayOfRef) {
            missing.push(ref)
            continue
          }
          // 该轮之后同一会话里的工具调用（最多 40 个事件），用来回答「这个决定是怎么落地的」
          let tools = []
          try {
            if (dayOfRef) {
              const { rows } = await readEvents(dataDir, dayOfRef)
              const seq = Number(String(ref).split('#')[1]) || 0
              const sid = String(ref).split('#')[0]
              tools = rows
                .filter((row) => row.sid === sid && Number(row.seq) >= seq && Number(row.seq) <= seq + 40 && row.kind === 'tool')
                .slice(0, 4)
                .map((row) => ({ tool: String(row.tool || ''), target: String(row.arg || row.path || '').split(/[\\/]/).pop() }))
            }
          } catch {
            tools = []
          }
          evidence.push({ ref, day: dayOfRef, title: title || ref, claim, importance: entry?.importance || 1, tools })
        }
        if (!fact && day) {
          for (const entry of entries.filter((item) => item.day === day).sort((a, b) => (b.importance || 1) - (a.importance || 1)).slice(0, limit)) {
            evidence.push({ ref: entry.ref, day: entry.day, title: entry.title, claim: entry.claim || '', importance: entry.importance || 1, tools: [] })
          }
        }
        return {
          found: true,
          query,
          day,
          fact: fact
            ? {
                id: fact.id,
                kind: fact.kind,
                title: fact.title,
                statement: fact.statement || '',
                rationale: fact.rationale || '',
                detector: fact.detector || '',
                expiresWhen: fact.expiresWhen || '',
                status: fact.status || '',
                project: fact.project || '',
                workspaces: Array.isArray(fact.workspaces) ? fact.workspaces : [],
                bornOn: fact.bornOn || '',
                supersededBy: fact.supersededBy || '',
              }
            : {},
          evidence,
          missing,
          stale: Boolean(fact && fact.evidenceStale),
          note: fact ? '' : `按天列证据（${day}）`,
        }
      },
    }),
  )

  ctx.effect(() =>
    ctx.tools.register({
      name: 'chronicle_capsule',
      description: '起居注时间胶囊：给未来的自己留一句话，追加到 vault/capsules/YYYY.md（不参与打分，纯留存）。',
      parameters: {
        type: 'object',
        properties: { text: { type: 'string', description: '要留下的一句话' } },
        required: ['text'],
        additionalProperties: false,
      },
      output: {
        schema: TOOL_SCHEMAS.chronicle_capsule,
        render(_args, value) {
          return [{ type: 'text', text: `已存入 ${value.path}（${value.day}）` }]
        },
      },
      async execute(args) {
        const text = String(args?.text || '').trim()
        if (!text) throw new Error('text 不能为空')
        const day = dayKey(Date.now())
        const year = day.slice(0, 4)
        const path = join(vaultDir, 'capsules', `${year}.md`)
        // 追加写，不再「读全文 → 改 → 整文件重写」（2026-12-04 评审 P2：两次并发调用只留后一条）。
        // 首次创建时先原子写表头；之后每次只 append 一行，单次 appendFile 对短行是原子的。
        await ensureDir(join(vaultDir, 'capsules'))
        if (!(await readMaybe(path))) await writeAtomic(path, `# 时间胶囊 ${year}\n`)
        await appendFile(path, `- **${day}** ${text.replace(/\r?\n/g, ' ')}\n`, 'utf8')
        return { day, path }
      },
    }),
  )

  /* ---------- 启动：先刷一次，再跑一次 tick（补偿漏掉的天） ---------- */
  //
  // 卸载标志：启动序列是异步的，apply() 返回后它还在写盘。
  // 没有这个标志的话，用户在启动过程中禁用插件 → 它仍会往 vault 写文件
  // （2026-11-10 实测：测试里 rm 临时目录撞 ENOTEMPTY）。
  ctx.effect(() => () => {
    disposed = true
  })

  void (async () => {
    try {
      await ensureVault(vaultDir)
      if (disposed) return
      // 清掉被杀进程留下的临时文件（只动 24 小时前的）
      try {
        const removed = await sweepTmpFiles(dataDir)
        if (removed.length > 0) lastError = `已清理残留临时文件 ${removed.length} 个：${removed.slice(0, 3).join(', ')}`
      } catch {
        /* 清扫失败不影响启动 */
      }
      if (disposed) return
      // 一次性迁移（2026-11-14）：v2.4.2 之前手动收口不写 closedStamps，
      // 导致 doctor 常年警告「已收口但没记事件时间戳 N 天」、且这些天永不重收。
      // 语义 = 以当前事件文件内容作为收口基线；之后有追加仍会触发重收。
      try {
        const s = await getState()
        const stamps = await eventDayStamps(dataDir)
        const migrated = migrateStamps(s, { dayStamps: stamps, version: 1 })
        if (migrated.changed) await writeState(dataDir, s)
      } catch (error) {
        lastError = String(error?.message || error).slice(0, 300)
      }
      if (disposed) return
      // 事实 id 加工作区（2026-12-04 评审 §5.2-A，一次性）：老 id 只按标题对齐，
      // 同一句话在不同项目里会互相覆盖（本机实测 26 条事实跨 ≥2 工作区）。
      // 只迁移恰好一个已知工作区的事实；多工作区的历史事实保持原 id（不猜）。
      try {
        const s = await getState()
        if (!s.factsIdMigration) {
          const before = await readFacts(dataDir)
          const { facts: migrated, renamed, merged } = migrateFactWorkspaceIds(before)
          if (renamed > 0 || merged > 0) {
            await writeFactsIndex(dataDir, migrated)
            // 重写页面/MEMORY.md，并把旧 id 的孤儿页归档到 facts/_superseded/
            await persistFacts({ dataDir, vaultDir, incoming: [], generatedAt: new Date().toISOString() })
          }
          s.factsIdMigration = 1
          s.factsIdMigratedAt = Date.now()
          s.factsIdRenamed = renamed
          s.factsIdMerged = merged
          await writeState(dataDir, s)
        }
      } catch (error) {
        lastError = String(error?.message || error).slice(0, 300)
      }
      if (disposed) return
      await flushNow()
      if (disposed) return
      // 启动即开始后台回捞（不 await）：165 个候选要分很多批，不能挡启动
      // 不 await：后台回捞失败（目录被删、宿主卸载）不能变成未处理的 rejection
      void backfillLoop(dayKey(Date.now())).catch(() => {})
      await runTick('boot')
      if (disposed) return
      // keepDays 清理必须在收口**之后**（2026-12-04 评审 P0）：原来先删后收，
      // 长假后开机时 keepDays=30 会把还没来得及收口的那几天先删掉 ——
      // 它们既不进产物、也不进 dropped / catchUpDropped，从此永久缺失且无人报出。
      // （0 = 永不清理，默认）。清掉的每天记进 state.prunedDays 供 ping 报出。
      try {
        const removed = await pruneEventDays(dataDir, Number(config.keepDays) || 0)
        if (removed.length > 0) {
          const s = await getState()
          s.prunedDays = [...new Set([...(s.prunedDays || []), ...removed])].sort().slice(-30)
          s.lastPruneAt = Date.now()
          await writeState(dataDir, s)
        }
      } catch (error) {
        lastError = String(error?.message || error).slice(0, 300)
      }
      if (disposed) return
      await refreshCorpus()
    } catch (error) {
      lastError = String(error?.message || error).slice(0, 300)
    }
  })()
}
