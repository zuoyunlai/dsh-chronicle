/**
 * 2026-12-04 评审修订的回归用例（对应 docs/REVIEW-2026-12-04.md §3 / §5.1）。
 *
 * 每条都对应一个真实故障或真实数据形态，不测「函数能被调用」：
 *   P0 面板守卫绕过 / 并发收口丢事实 / keepDays 先删后收
 *   P1 LLM 超时不取消 / 缓存永不命中 / 脱敏漏形态 / 规则档无归属
 *   P2 工具名型标题进事实 / 疑问句算决策 / 暴露计数混进 hits / tmp 残留
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, mkdir, writeFile, readFile, utimes, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { closeDay, scoreOneDay, eventFingerprint, capTurnsForPrompt } from '../lib/close.js'
import { withTimeoutAndAbort } from '../lib/backfill.js'
import { redactText } from '../lib/redact.js'
import { factsOfDay, mergeFactList, persistFacts, bumpFactExposures, bumpFactHits, readFacts, isToolNameTitle, looksLikeQuestion } from '../lib/facts.js'
import { sweepTmpFiles } from '../lib/store.js'
import { createChronicleApi } from '../lib/api.js'
import { settledDays, dayKey } from '../lib/time.js'

async function withDirs(fn) {
  const dataDir = await mkdtemp(join(tmpdir(), 'chronicle-p17-'))
  const vaultDir = await mkdtemp(join(tmpdir(), 'chronicle-p17v-'))
  try {
    await mkdir(join(dataDir, 'events'), { recursive: true })
    return await fn(dataDir, vaultDir)
  } finally {
    await rm(dataDir, { recursive: true, force: true, maxRetries: 5 })
    await rm(vaultDir, { recursive: true, force: true, maxRetries: 5 })
  }
}

function userRow(day, seq, text, sid = 's1') {
  return { v: 1, sid, seq, ts: `${day}T10:0${seq}:00+08:00`, kind: 'user', text, chars: text.length }
}

/* ---------- P0：并发收口不再丢事实 ---------- */

test('并发收口两天天：两条事实都在（原来后写者覆盖先写者）', async () => {
  await withDirs(async (dataDir, vaultDir) => {
    const days = ['2026-11-09', '2026-11-10']
    // 两句必须语义不同：mergeFactList 会把「只说法的同一件事」按相似度合并（这是设计），
    // 这条用例测的是并发覆盖，不是去重。
    const texts = ['我们决定把收口改成跨午夜收昨天并定稿', '决定数据库迁移到 sqlite 并定稿']
    for (const [i, day] of days.entries()) {
      // 两天的 sid 必须不同：mergeFactList 把「共享同一证据 ref」当成同一件事的强判据，
      // 用同一个 sid#1 会让两条事实被合并（那是设计，不是本用例要测的东西）。
      const lines = [userRow(day, 1, texts[i], `s${i + 1}`)]
      await writeFile(join(dataDir, 'events', `${day}.jsonl`), lines.map((l) => JSON.stringify(l)).join('\n') + '\n')
    }
    const results = await Promise.all(days.map((day) => closeDay({ dataDir, vaultDir, day, floor: 3, gitCommit: false })))
    assert.ok(results.every((r) => r.closed), '两天都应收口成功')
    const facts = await readFacts(dataDir)
    const titles = facts.map((f) => f.title)
    assert.equal(facts.length, 2, `两条事实都要在，实际：${JSON.stringify(titles)}`)
  })
})

/* ---------- P0：keepDays 先删后收 ---------- */

test('keepDays：有戳的天即使 closedDays 列表截断也不重收（settledDays）', () => {
  const now = Date.parse('2026-12-04T10:00:00+08:00')
  const r = settledDays({
    now,
    daysWithEvents: ['2026-09-01'],
    closedDays: [],
    dayStamps: { '2026-09-01': 100 },
    closedStamps: { '2026-09-01': 100 },
  })
  assert.deepEqual(r.days, [])
})

/* ---------- P1：LLM 超时真正 abort ---------- */

test('withTimeoutAndAbort：超时后 signal 必须已 abort（不是只 race）', async () => {
  let seen = null
  const started = Date.now()
  await assert.rejects(
    withTimeoutAndAbort(
      (signal) =>
        new Promise(() => {
          seen = signal
        }),
      30,
      '测试调用',
    ),
    /超时/,
  )
  assert.ok(seen, 'signal 必须传进 start')
  assert.equal(seen.aborted, true, '超时必须 abort，否则底层调用继续烧 token')
  assert.ok(Date.now() - started < 2000, '不能等到真实超时')
})

/* ---------- P1：缓存键 = 事件集指纹 ---------- */

test('scoreOneDay：同一天第二次收口命中缓存，不再调模型', async () => {
  await withDirs(async (dataDir) => {
    const day = '2026-11-09'
    const lines = [userRow(day, 1, '我们决定把收口改成跨午夜收昨天并定稿'), userRow(day, 2, '继续')]
    await writeFile(join(dataDir, 'events', `${day}.jsonl`), lines.map((l) => JSON.stringify(l)).join('\n') + '\n')
    let calls = 0
    const enhance = async ({ turns }) => {
      calls += 1
      return [{ ref: turns[0].ref, title: '收口改跨午夜', claim: '定了', importance: 5, kind: 'decision', section: 'decisions' }]
    }
    const first = await scoreOneDay({ dataDir, day, enhance, promptVersion: 'v1' })
    assert.equal(first.scoring, 'llm')
    assert.equal(calls, 1)
    const second = await scoreOneDay({ dataDir, day, enhance, promptVersion: 'v1' })
    assert.equal(second.scoring, 'llm')
    assert.equal(calls, 1, '命中缓存不能再调模型（原来 ref 集校验永远不成立 ⇒ 每次都调）')
    assert.ok(eventFingerprint([{ sid: 'a', seq: 1 }]) !== eventFingerprint([{ sid: 'a', seq: 1 }, { sid: 'a', seq: 2 }]))
  })
})

/* ---------- P1：规则档也要有归属 ---------- */

test('scoreOneDay：规则档条目带 project = ws（否则事实全落 unknown）', async () => {
  await withDirs(async (dataDir) => {
    const day = '2026-11-09'
    const row = { ...userRow(day, 1, '我们决定把日报改成固定四块结构'), ws: 'demo-project' }
    await writeFile(join(dataDir, 'events', `${day}.jsonl`), JSON.stringify(row) + '\n')
    // closeDay 内部走 scoreOneDay；这里直接看条目字段
    await closeDay({ dataDir, vaultDir: join(dataDir, 'vault'), day, floor: 3, gitCommit: false })
    const facts = await readFacts(dataDir)
    assert.ok(facts.length >= 1)
    for (const fact of facts) {
      assert.notEqual(fact.project, 'unknown', '规则档的 project 不能是 unknown')
      assert.equal(fact.project, 'demo-project')
    }
  })
})

/* ---------- P1：脱敏补形态 ---------- */

test('redact：AWS secret / 腾讯 AKID / Google OAuth / SendGrid / PGP 私钥都要命中', () => {
  const cases = [
    ['aws_secret_access_key=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', 'aws-secret'],
    [['AKID', 'z0KrxisEx', 'xxxxxxxxxxxxxxxxxxxx'].join(''), 'tencent-secret-id'],
    ['GOCSPX-abcdefghijklmnopqrstuvwx', 'vendor-key-2'],
    ['SG.abcdefghijklmnopqrstuv.ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcd', 'vendor-key-2'],
    ['-----BEGIN PGP PRIVATE KEY BLOCK-----\nxx\n-----END PGP PRIVATE KEY BLOCK-----', 'private-key'],
    ['-----BEGIN EC PRIVATE KEY-----\nxx\n-----END EC PRIVATE KEY-----', 'private-key'],
  ]
  for (const [text, rule] of cases) {
    const r = redactText(text)
    assert.ok(r.total > 0, `${rule} 必须命中：${text.slice(0, 30)}`)
    assert.ok(r.hits[rule], `${rule} 分类要对，实际 ${JSON.stringify(r.hits)}`)
  }
})

/* ---------- P2：工具名标题不进事实 / 疑问句不算决策 ---------- */

test('factsOfDay：工具名型标题被跳过，疑问句标题降为 question', () => {
  assert.equal(isToolNameTitle('pwsh（3 次工具调用）'), true)
  assert.equal(isToolNameTitle('改 index.js'), false)
  assert.equal(looksLikeQuestion('能用rust开发一个类似dsh的系统吗'), true)
  assert.equal(looksLikeQuestion('能不能把日报改成四块'), true)
  assert.equal(looksLikeQuestion('日报改固定四块结构'), false)

  const facts = factsOfDay({
    day: '2026-11-09',
    entries: [
      { ref: 'a#1', section: 'decisions', title: 'pwsh（2 次工具调用）', claim: '收到', basis: '改动 2 个文件', ws: 'p' },
      { ref: 'a#2', section: 'decisions', title: '能把这个系统翻译成中文吗', claim: '能', basis: '', ws: 'p' },
      { ref: 'a#3', section: 'decisions', title: '日报改固定四块结构', claim: '定了', basis: '避免碎片', ws: 'p' },
    ],
  })
  assert.equal(facts.length, 2, '工具名型那条不进事实层')
  assert.equal(facts.find((f) => f.title.includes('翻译成中文')).kind, 'question')
  assert.equal(facts.find((f) => f.title.includes('四块')).kind, 'decision')
  assert.deepEqual(facts[0].workspaces, ['p'])
})

/* ---------- P2：exposures 与 hits 分开 ---------- */

test('注入记账记 exposures，不动 hits', async () => {
  await withDirs(async (dataDir) => {
    await persistFacts({
      dataDir,
      vaultDir: join(dataDir, 'vault'),
      incoming: [{ id: 'pitfall-x', kind: 'pitfall', title: 'x', statement: 's', rationale: '', project: 'p', bornOn: '2026-12-01', status: 'single', hits: 0, evidence: ['s1#1'], timeline: [{ day: '2026-12-01', ref: 's1#1' }] }],
      generatedAt: new Date().toISOString(),
    })
    await bumpFactExposures(dataDir, ['s1#1'])
    let facts = await readFacts(dataDir)
    assert.equal(facts[0].exposures, 1)
    assert.equal(facts[0].hits, 0, '注入不能算 hits')
    await bumpFactHits(dataDir, ['s1#1'])
    facts = await readFacts(dataDir)
    assert.equal(facts[0].hits, 1, '检索才算 hits')
  })
})

/* ---------- P2：tmp 残留清扫 ---------- */

test('sweepTmpFiles：只删 24 小时前的 tmp-<pid>-<rand>', async () => {
  await withDirs(async (dataDir) => {
    const old = join(dataDir, 'state.json.tmp-61240-ju36yo')
    const fresh = join(dataDir, 'state.json.tmp-99999-abcdef')
    await writeFile(old, '{}')
    await writeFile(fresh, '{}')
    const ancient = new Date(Date.now() - 48 * 3600 * 1000)
    await utimes(old, ancient, ancient)
    const removed = await sweepTmpFiles(dataDir)
    assert.deepEqual(removed, ['state.json.tmp-61240-ju36yo'])
    const left = await readdir(dataDir)
    assert.ok(left.includes('state.json.tmp-99999-abcdef'), '正在写的 tmp 不能删')
    assert.ok(!left.includes('state.json.tmp-61240-ju36yo'))
  })
})

/* ---------- P2：面板 facts 端点补 q / scope ---------- */

test('面板 facts 端点：q 与 scope 过滤生效', async () => {
  const facts = [
    { id: 'a', kind: 'decision', scope: 'general', project: 'p', title: '日报改四块', statement: '定了' },
    { id: 'b', kind: 'pitfall', scope: 'tool-self', project: 'p', title: '工具表消失', statement: '查 peer' },
  ]
  const api = createChronicleApi({
    loadCorpus: async () => ({ entries: [], edges: [] }),
    neighborsOf: async () => [],
    readFacts: async () => facts,
    readArcs: async () => [],
    loadGraph: async () => ({ nodes: [], edges: [], total: 0 }),
    readState: async () => ({}),
    buildViz: () => ({}),
  })
  assert.equal((await api.facts({ q: '四块' })).total, 1)
  assert.equal((await api.facts({ scope: 'tool-self' })).facts[0].id, 'b')
  assert.equal((await api.facts({ kind: 'pitfall', q: 'peer' })).total, 1)
})

/* ---------- P2：prompt 输入预算 ---------- */

test('capTurnsForPrompt：超过上限时按规则分取高分轮', () => {
  const turns = Array.from({ length: 300 }, (_, i) => ({ ref: `s#${i}`, ts: `2026-11-09T10:00:${String(i % 60).padStart(2, '0')}+08:00` }))
  const entries = turns.map((turn, i) => ({ ref: turn.ref, importance: i === 250 ? 5 : 2 }))
  const capped = capTurnsForPrompt(turns, entries, 200)
  assert.equal(capped.capped, true)
  assert.equal(capped.turns.length, 200)
  assert.ok(capped.turns.some((turn) => turn.ref === 's#250'), '高分轮必须留下')
  assert.equal(capTurnsForPrompt(turns.slice(0, 10), entries, 200).capped, false)
})

/* ---------- P1：事实 id 加工作区（一次性迁移） ---------- */

test('migrateFactWorkspaceIds：单工作区加后缀、多工作区不动、撞车合并', async () => {
  const { migrateFactWorkspaceIds } = await import('../lib/facts.js')
  const r = migrateFactWorkspaceIds([
    { id: 'decision-a', kind: 'decision', title: 'a', workspaces: ['p1'], evidence: ['s1#1'], timeline: [{ day: '2026-12-01', ref: 's1#1' }] },
    { id: 'decision-b', kind: 'decision', title: 'b', workspaces: ['p1', 'p2'], evidence: ['s1#2'], timeline: [] },
    { id: 'decision-c@p1', kind: 'decision', title: 'c', workspaces: ['p1'], evidence: [], timeline: [] },
  ])
  assert.equal(r.renamed, 1)
  assert.ok(r.facts.some((f) => f.id === 'decision-a@p1'))
  assert.ok(r.facts.some((f) => f.id === 'decision-b'), '多工作区不猜，保持原 id')
  assert.ok(r.facts.some((f) => f.id === 'decision-c@p1'))

  const collide = migrateFactWorkspaceIds([
    { id: 'decision-x', kind: 'decision', title: 'x', workspaces: ['p'], evidence: ['s1#1'], timeline: [{ day: 'd1', ref: 's1#1' }] },
    { id: 'decision-x@p', kind: 'decision', title: 'x', workspaces: ['p'], evidence: ['s2#1'], timeline: [{ day: 'd2', ref: 's2#1' }] },
  ])
  assert.equal(collide.merged, 1)
  assert.equal(collide.facts.length, 1)
  assert.deepEqual(collide.facts[0].evidence.sort(), ['s1#1', 's2#1'])
})

/* ---------- §5.3：周文件文件改动聚合 ---------- */

test('renderWeek：同一天的「改 X」聚合成一行，证据 ref 全量保留', async () => {
  const { renderWeek } = await import('../lib/render.js')
  const entries = [
    { ref: 's1#1', title: '改 a.js', claim: '改了', basis: '改 2 个文件', importance: 4, section: 'projects', ws: 'p' },
    { ref: 's1#2', title: '改 a.js（11:20）', claim: '又改', basis: '', importance: 4, section: 'projects', ws: 'p' },
    { ref: 's1#3', title: '改 b.js', claim: '改了', basis: '', importance: 3, section: 'projects', ws: 'p' },
    { ref: 's1#4', title: '发版 v9.9.9', claim: '发了', basis: '不可逆动作', importance: 5, section: 'projects', ws: 'p' },
  ]
  const md = renderWeek({
    weekId: '2026-W46',
    days: [{ day: '2026-11-09', entries, sections: [{ key: 'projects', title: '项目进展', refs: entries.map((e) => e.ref) }] }],
    floor: 3,
  })
  assert.match(md, /### 文件改动（3）/, '三条「改 X」聚合成一格')
  const line = md.split('\n').find((l) => l.includes('×2'))
  assert.ok(line && line.includes('`s1#1`') && line.includes('`s1#2`') && line.includes('`s1#3`'), '证据 ref 必须全量保留：' + line)
  assert.ok(!/- \*\*★4 改 a\.js\*\*/.test(md), '聚合掉的条目不逐条铺开')
  assert.match(md, /- \*\*★5 发版 v9\.9\.9\*\*/, '非文件改动条目照常列出')
})

/* ---------- §5.2-E：MEMORY.md 晋升门槛 ---------- */

test('renderMemoryIndex：单次得出且无重评条件的决策折叠进流水，约定/坑/复现留在主索引', async () => {
  const { renderMemoryIndex, isPromotedFact } = await import('../lib/facts.js')
  assert.equal(isPromotedFact({ kind: 'decision', status: 'single' }), false)
  assert.equal(isPromotedFact({ kind: 'decision', status: 'single', expiresWhen: '用户量过千' }), true)
  assert.equal(isPromotedFact({ kind: 'decision', status: 'repeated' }), true)
  assert.equal(isPromotedFact({ kind: 'pitfall', status: 'single' }), true)
  assert.equal(isPromotedFact({ kind: 'convention', status: 'single' }), true)

  const md = renderMemoryIndex({
    facts: [
      { id: 'decision-流水', kind: 'decision', scope: 'general', project: 'p', title: '流水决策', status: 'single' },
      { id: 'convention-规矩', kind: 'convention', scope: 'general', project: 'p', title: '一条规矩', status: 'single' },
    ],
    generatedAt: '2026-12-04T00:00:00Z',
  })
  assert.match(md, /## 约定与口径（1）/)
  assert.match(md, /\[\[convention-规矩\]\]/)
  assert.doesNotMatch(md, /## 决策（1）/, '未晋升的决策不再占主索引版面')
  const flow = md.slice(md.indexOf('<details>'))
  assert.match(flow, /\[\[decision-流水\]\]/, '流水必须还在，只是折叠')
  assert.match(md, /其中晋升 1 条/)
})

/* ---------- §5.2-C：标题优先「工作区 · 动作」 ---------- */

test('ruleScore：简短输入的标题优先「工作区 · 动作」，而不是「改 文件名」', async () => {
  const { condense } = await import('../lib/outline.js')
  const { ruleScore } = await import('../lib/score.js')
  const turn = condense({
    sid: 's1', seq: 1, ts: '', user: '继续', assistant: '把收口挪到跨午夜后重试。',
    tools: ['edit'], files: ['E:/x/lib/close.js'], failures: 0, userChars: 2, ws: 'dsh-chronicle',
  })
  const scored = ruleScore(turn)
  assert.match(scored.title, /^dsh-chronicle · /, '有工作区时标题应是「工作区 · 动作」，实际：' + scored.title)
  assert.ok(!/^改 /.test(scored.title))
  // 没有工作区时退回原行为（「改 文件名」）
  const bare = condense({ sid: 's1', seq: 2, ts: '', user: '继续', assistant: '', tools: ['edit'], files: ['E:/x/a.js'], failures: 0, userChars: 2 })
  assert.equal(ruleScore(bare).title, '改 a.js')
})

/* ---------- §5.2-B：规则只筛候选 ---------- */

test('selectPromptCandidates：候选够多只送 ★>=3，安静的半天回退全量', async () => {
  const { selectPromptCandidates } = await import('../lib/close.js')
  const turns = Array.from({ length: 20 }, (_, i) => ({ ref: `s#${i}` }))
  const entries = turns.map((turn, i) => ({ ref: turn.ref, importance: i < 12 ? 4 : 1 }))
  assert.equal(selectPromptCandidates(turns, entries).length, 12, '只送高分轮')
  const few = Array.from({ length: 5 }, (_, i) => ({ ref: `s#${i}` }))
  assert.equal(selectPromptCandidates(few, few.map((t) => ({ ref: t.ref, importance: 4 }))).length, 5, '太少就回退全量')
})

/* ---------- §6.3：end-dating + 反向 supersedes 链 ---------- */

test('applySupersedes：旧事实记 end-dating，新事实记反向 supersedes，页面两处都渲染', async () => {
  const { applySupersedes } = await import('../lib/supersede.js')
  const { renderFactPage } = await import('../lib/facts.js')
  const oldFact = { id: 'decision-旧', kind: 'decision', title: '旧', bornOn: '2026-11-01', status: 'single' }
  const newFact = { id: 'decision-新', kind: 'decision', title: '新', bornOn: '2026-12-01', status: 'single' }
  applySupersedes([oldFact, newFact], [{ oldId: 'decision-旧', newId: 'decision-新' }])
  assert.equal(oldFact.supersededOn, '2026-12-01', '旧结论要带被取代日期')
  assert.deepEqual(newFact.supersedes, ['decision-旧'], '新结论要带反向链')
  const page = renderFactPage(oldFact)
  assert.match(page, /已被取代：`decision-新`（2026-12-01）/)
  const newer = renderFactPage({ ...newFact, supersededBy: '' })
  assert.match(newer, /取代了：`decision-旧`/)
})

/* ---------- §6.3：导出带证据 ref，未核验显式降级 ---------- */

test('renderRulesMarkdown：规则带证据 ref；证据悬空的标「未核验」；页面声明 scope', async () => {
  const { renderRulesMarkdown } = await import('../lib/rules.js')
  const { renderFactPage } = await import('../lib/facts.js')
  const md = renderRulesMarkdown(
    [
      { id: 'convention-a', kind: 'convention', scope: 'general', project: 'p', title: '规矩 A', statement: '先核实', status: 'single', evidence: ['s1#1'], timeline: [] },
      { id: 'pitfall-b', kind: 'pitfall', scope: 'general', project: 'p', title: '坑 B', detector: '看到 X 就查 Y', rationale: '根因 Z', status: 'single', evidence: ['s2#2'], evidenceStale: true, timeline: [] },
    ],
    { generatedAt: '2026-12-04' },
  )
  assert.match(md, /\*\*规矩 A\*\*：先核实 · `s1#1`/, '导出要带证据 ref')
  assert.match(md, /先查：坑 B（根因 Z）\(证据未核验，谨慎采用\) · `s2#2`|先查：坑 B（根因 Z）（证据未核验，谨慎采用） · `s2#2`/, '悬空证据要显式降级：' + md)
  const page = renderFactPage({ id: 'x', kind: 'convention', title: 'x', project: 'p', scope: 'tool-self', bornOn: 'd', status: 'single', evidence: [] })
  assert.match(page, /^scope: tool-self$/m, '事实页要声明 scope')
})

/* ---------- §6.4：独立 CLI 收口 ---------- */

test('CLI：close <day> 不需要宿主，直接产出周文件（--help 返回 0）', async () => {
  const { run } = await import('../bin/chronicle.mjs')
  await withDirs(async (dataDir, vaultDir) => {
    const day = '2026-12-01'
    await writeFile(
      join(dataDir, 'events', `${day}.jsonl`),
      JSON.stringify({ v: 1, sid: 's1', seq: 1, ts: `${day}T10:00:00+08:00`, kind: 'user', text: '决定把 CLI 收口先做出来', chars: 13, ws: 'p' }) + '\n',
    )
    const code = await run(['node', 'chronicle.mjs', 'close', day, '--data', dataDir, '--vault', vaultDir, '--no-git'])
    assert.equal(code, 0)
    const files = (await readdir(join(vaultDir, 'chronicle'))).filter((name) => name.endsWith('.md'))
    assert.equal(files.length, 1, '应产出周文件')
    assert.equal(await run(['node', 'chronicle.mjs', '--help']), 0)
    assert.equal(await run(['node', 'chronicle.mjs', 'close', '2026-01-01', '--data', dataDir, '--vault', vaultDir]), 1, '没有事件返回 1')
  })
})

/* ---------- locale 路由：宿主侧外提第一步 ---------- */

test('面板 locale 端点：返回 zh/en 文案表；未接线时返回空表不炸', async () => {
  const { createChronicleApi } = await import('../lib/api.js')
  const base = { loadCorpus: async () => ({ entries: [], edges: [] }), neighborsOf: async () => [] }
  assert.deepEqual((await createChronicleApi(base).locale()), { zh: {}, en: {} })
  const api = createChronicleApi({ ...base, readLocale: async () => ({ zh: { title: '起居注' }, en: { title: 'Chronicle' } }) })
  const value = await api.locale()
  assert.equal(value.zh.title, '起居注')
  assert.equal(value.en.title, 'Chronicle')
})

/* ---------- §6.4：Claude Code 适配器 + CLI import ---------- */

test('parseClaudeCodeSession：user/assistant/tool/toolresult 映射，思考块丢弃，成功结果不留正文', async () => {
  const { parseClaudeCodeSession } = await import('../lib/adapters/claude-code.mjs')
  const t = '2026-11-20T14:44:01.537Z'
  const line = (o) => JSON.stringify({ timestamp: t, sessionId: 'sess-1', cwd: 'E:\\w\\demo', ...o })
  const text = [
    line({ type: 'user', message: { role: 'user', content: '把收口改成跨午夜' } }),
    line({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'thinking', thinking: 'x' }, { type: 'text', text: '定了。' }] } }),
    line({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', name: 'Edit', input: { file_path: 'E:/w/demo/a.js' } }] } }),
    line({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', is_error: true, content: 'Error: boom' }] } }),
    line({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', is_error: false, content: 'ok' }] } }),
    line({ type: 'user', isSidechain: true, message: { role: 'user', content: '子代理' } }),
  ].join('\n')
  const { rows, skipped } = parseClaudeCodeSession(text)
  assert.equal(rows.length, 5, '子代理那份被跳过')
  assert.equal(skipped, 2, '思考块 + 子代理各一次')
  assert.deepEqual(rows.map((r) => r.kind), ['user', 'assistant', 'tool', 'toolresult', 'toolresult'])
  assert.equal(rows[2].tool, 'Edit')
  assert.equal(rows[2].arg, 'E:/w/demo/a.js')
  assert.equal(rows[3].ok, false)
  assert.match(rows[3].text, /boom/)
  assert.ok(!('text' in rows[4]), '成功的 toolresult 不留正文')
  assert.equal(rows[0].ws, 'demo')
  assert.equal(new Set(rows.map((r) => r.seq)).size, 5, 'seq 递增且唯一')
})

test('CLI import claude-code：写入事件行，重复导入按 sid#seq 去重', async () => {
  const { run } = await import('../bin/chronicle.mjs')
  await withDirs(async (dataDir) => {
    const file = join(dataDir, 'session.jsonl')
    const t = '2026-11-20T14:44:01.537Z'
    const base = { timestamp: t, sessionId: 'sess-9', cwd: 'E:\\w\\demo' }
    await writeFile(
      file,
      [
        JSON.stringify({ ...base, type: 'user', message: { role: 'user', content: '决定先做适配器' } }),
        JSON.stringify({ ...base, type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: '好' }] } }),
      ].join('\n') + '\n',
    )
    assert.equal(await run(['node', 'c', 'import', 'claude-code', file, '--data', dataDir]), 0)
    const day = '2026-11-20'
    const first = (await readFile(join(dataDir, 'events', `${day}.jsonl`), 'utf8')).trim().split('\n')
    assert.equal(first.length, 2)
    assert.equal(await run(['node', 'c', 'import', 'claude-code', file, '--data', dataDir]), 0)
    const second = (await readFile(join(dataDir, 'events', `${day}.jsonl`), 'utf8')).trim().split('\n')
    assert.equal(second.length, 2, '重复导入不能写重复行')
  })
})

/* ---------- locale 真源与派生物一致 ---------- */

test('locale/*.json 是 client 内联表的派生：键集与值一致（漂移门）', async () => {
  const { readFile } = await import('node:fs/promises')
  const { extractI18N } = await import('../scripts/gen-locale.mjs')
  const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')
  const I18N = extractI18N(source)
  for (const lang of ['zh', 'en']) {
    const json = JSON.parse(await readFile(new URL(`../locale/${lang}.json`, import.meta.url), 'utf8'))
    const inline = Object.keys(I18N[lang]).sort()
    const onDisk = Object.keys(json).filter((key) => key !== 'meta').sort()
    assert.deepEqual(onDisk, inline, `${lang} 的 locale 文件与内联表键集不同`)
    for (const key of inline) assert.equal(json[key], I18N[lang][key], `${lang}.${key} 文案不一致`)
  }
})

/* ---------- 近 7 天摘要：summary.digest 全量聚合 ---------- */

test('summary.digest：按天聚合真实条数与 top，不受 recent 分页上限影响', async () => {
  const { createChronicleApi } = await import('../lib/api.js')
  const dayOf = (ago) => {
    const d = new Date(Date.now() - ago * 86400000)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  const entries = []
  for (let i = 0; i < 12; i += 1) entries.push({ ref: `a#${i}`, day: dayOf(0), title: `今天的第 ${i} 条`, importance: i, daySummary: '今天的日结' })
  for (let i = 0; i < 3; i += 1) entries.push({ ref: `b#${i}`, day: dayOf(1), title: `昨天的第 ${i} 条`, importance: 3 })
  entries.push({ ref: 'c#1', day: dayOf(9), title: '窗口外', importance: 5 })
  const api = createChronicleApi({ loadCorpus: async () => ({ entries, edges: [] }) })
  const summary = await api.summary()
  assert.equal(summary.digest.length, 2, '7 天窗口内只有两天')
  const today = summary.digest.find((d) => d.day === dayOf(0))
  assert.equal(today.count, 12, '条数必须是真实条数，不是分页后的')
  assert.equal(today.tops.length, 5, '每天 top 默认 5 条')
  assert.equal(today.tops[0].importance, 11)
  assert.equal(today.summary, '今天的日结')
})
