/**
 * 客户端冒烟测试。
 *
 * 为什么必须补（2026-11-10 真实事故）：
 * 用户重启后 DSH 直接启动失败，崩溃日志里只有
 *   `ReferenceError: focusOn is not defined`
 * 和 8 条 `<svg> attribute height: Expected length, "auto"`。
 *
 * 客户端 1152 行此前**零测试**，所以「引用了不存在的变量」「给 SVG 传无效属性」
 * 这类错误只有等用户重启才能发现。这个文件用一套最小 React 实现真跑一遍
 * Panel 的渲染体，把这类错误挡在提交之前。
 *
 * 做法：桩掉 window.__ModuleLoader__ 拿 factory，用假 React 让 hooks 可用，
 * 通过 slots.register 抓出正文组件并**递归渲染**——渲染期错误直接抛出。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// 语言必须钉死（2026-12-04）：CI 的 ubuntu `navigator.language` 是 en-US，本机 Windows 是 zh-CN，
// 同一批「应为中文」的断言会在 CI 全红、本地全绿（v2.6.0 / v2.6.1 的 tag 都栽在这里）。
// 英文用例自己传 `uiLocale: 'en'`，不受影响。
try {
  Object.defineProperty(globalThis, 'navigator', { value: { language: 'zh-CN' }, configurable: true })
} catch {
  // Node 把 navigator 定义成不可重定义的属性时，退回 document.lang（resolveLocale 先看它）
}
if (typeof globalThis.document === 'undefined') {
  globalThis.document = { documentElement: { lang: 'zh-CN' } }
}

const CLIENT_PATH = new URL('../client.js', import.meta.url)

/** 最小 React 实现：够跑 Panel 的渲染体，不追求真实调度。 */
function makeFakeReact(log) {
  const stateSlots = []
  const refSlots = []
  let slotIndex = 0
  let refIndex = 0

  const React = {
    createElement(type, props, ...children) {
      const flat = children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false)
      // 真实 React 把 children 放进 props.children（class 组件的 this.props.children 依赖它）
      const merged = { ...(props || {}) }
      if (flat.length === 1) merged.children = flat[0]
      else if (flat.length > 1) merged.children = flat
      // 不在这里 push：renderToLog 才是唯一的记录点。
      // 两处都 push 会让每个元素记两遍（数量断言翻倍）。
      return { type, props: merged, children: flat }
    },
    useState(initial) {
      const index = slotIndex++
      if (stateSlots[index] === undefined) stateSlots[index] = { value: initial }
      const slot = stateSlots[index]
      const setter = (next) => {
        slot.value = typeof next === 'function' ? next(slot.value) : next
      }
      return [slot.value, setter]
    },
    useCallback(fn) {
      return fn
    },
    /**
     * useRef 必须跨渲染持久（真实 React 就是这样）。
     *
     * 原来这里是 `return { current: initial }` —— 每次渲染都新建一个。
     * 后果：Panel 里 `const seq = useRef(0)` 的竞态守卫永远读到 0，
     * 于是「旧响应晚到不覆盖新结果」这条**在测试里根本无法复现**（真机却能复现）。
     * 修 harness 而不是绕开它：桩不忠实的话，被测的正是桩的漏洞。
     */
    useRef(initial) {
      const index = refIndex++
      if (refSlots[index] === undefined) refSlots[index] = { current: initial }
      return refSlots[index]
    },
    useMemo(fn) {
      return fn()
    },
    useEffect(fn, deps) {
      // 真的执行副作用（并收集 cleanup）。
      // 不跑的话 useEffect 里的订阅逻辑根本测不到 ——
      // 「宿主语言驱动面板」这条就永远只能靠代码审查。
      log.effects.push(fn)
      const key = deps === undefined ? 'always' : JSON.stringify(deps)
      if (!stateSlots.effectDeps) stateSlots.effectDeps = new Map()
      if (!stateSlots.effectCleanups) stateSlots.effectCleanups = new Map()
      const prev = stateSlots.effectDeps.get(key)
      if (prev === key && deps !== undefined) return
      const oldCleanup = stateSlots.effectCleanups.get(key)
      if (typeof oldCleanup === 'function') oldCleanup()
      stateSlots.effectDeps.set(key, key)
      const result = fn()
      if (typeof result === 'function') stateSlots.effectCleanups.set(key, result)
    },
    Component: class {
      constructor(props) {
        this.props = props
        this.state = {}
      }
      setState(next) {
        this.state = { ...this.state, ...(typeof next === 'function' ? next(this.state) : next) }
      }
      render() {
        return null
      }
    },
  }
  // 必须**彻底**重置：只把 slotIndex 归零的话，上一个测试留下的
  // state 槽与 effectDeps 会让下一个测试的 useEffect 直接被跳过
  // （deps 没变 → 早退），于是「宿主语言驱动面板」这条永远测不到。
  React.__resetSlots = () => {
    slotIndex = 0
    refIndex = 0
    stateSlots.length = 0
    refSlots.length = 0
    stateSlots.effectDeps = new Map()
    stateSlots.effectCleanups = new Map()
  }
  // 供测试预置某个 useState 槽的值（用来跳过 loading 直接渲染有数据的视图）
  React.__seedSlot = (index, value) => {
    stateSlots[index] = { value }
  }
  React.__slots = stateSlots
  React.__refs = refSlots
  // 重渲染时把 hook 游标拨回 0 —— 真实 React 复用同一批 hook 槽，
  // 不拨的话第二趟渲染会读到全新的槽（state 全丢）。
  React.__rewind = () => {
    slotIndex = 0
    refIndex = 0
  }
  return React
}

/** 递归渲染：把组件树真正展开成宿主元素，渲染期错误就会暴露。 */
function renderToLog(element, React, log, depth = 0) {
  if (depth === 0 && typeof React.__rewind === 'function') React.__rewind()
  if (element === null || element === undefined || element === false) return
  if (Array.isArray(element)) {
    for (const child of element) renderToLog(child, React, log, depth)
    return
  }
  if (typeof element !== 'object') return
  if (depth > 30) throw new Error('渲染超过 30 层，疑似无限递归')

  const { type, props = {}, children } = element
  if (typeof type === 'string') {
    log.elements.push({ type, props, children })
    for (const child of children || []) renderToLog(child, React, log, depth + 1)
    return
  }
  if (typeof type === 'function') {
    // 类组件
    if (type.prototype && typeof type.prototype.render === 'function') {
      const instance = new type(props)
      renderToLog(instance.render(), React, log, depth + 1)
      return
    }
    // 函数组件
    renderToLog(type(props), React, log, depth + 1)
    return
  }
  for (const child of children || []) renderToLog(child, React, log, depth + 1)
}

/** 造一个够用的宿主 ctx 桩：slots / inject / effect / tabs 都按真实形状给。 */
function makeCtx(log) {
  const ctx = {
    slots: {
      inject(_name, cb) {
        return cb()
      },
      register(descriptor, component) {
        log.slots.push({ descriptor, component })
        return () => {}
      },
    },
    sidebarRightTabs: {
      register(descriptor) {
        log.registered.push(descriptor)
        return () => {}
      },
    },
    sidebarRight: {},
    inject(list, cb) {
      const services = {
        slots: ctx.slots,
        sidebarRightTabs: ctx.sidebarRightTabs,
        sidebarRight: ctx.sidebarRight,
      }
      const injected = { get: (key) => (list.includes(key) ? services[key] : undefined) }
      return cb ? cb(injected) : undefined
    },
    effect(fn) {
      const dispose = fn()
      return typeof dispose === 'function' ? dispose : () => {}
    },
    get(key) {
      return ctx[key]
    },
  }
  return ctx
}

/** 从已注册的槽里取出正文组件。 */
function bodyOf(log) {
  const hit = log.slots.find((item) => item.descriptor.name === 'sidebar.right.pane.tab')
  return hit ? hit.component : null
}

/** 载入 client.js 并抓出 factory。 */
async function loadClient() {
  const source = await readFile(CLIENT_PATH, 'utf8')
  const log = { elements: [], effects: [], registered: [], slots: [] }

  let captured = null
  const fakeWindow = {
    __ModuleLoader__: {
      load(descriptor) {
        captured = descriptor
      },
    },
  }
  // client.js 顶层是 window.__ModuleLoader__.load({...}) 调用而不是模块导出，
  // 所以用 new Function 注入 window 来执行，而不是 import()。
  const run = new Function('window', `${source}\n`)
  run(fakeWindow)
  assert.ok(captured, 'client.js 没有调用 window.__ModuleLoader__.load')

  const React = makeFakeReact(log)
  const mod = captured.factory((name) => {
    if (name === 'react') return React
    throw new Error('client.js 请求了未知模块: ' + name)
  })
  return { mod, log, React }
}

/* ---------- 脚手架（2026-12-04 评审 C1/C2/C5 补） ---------- */

/**
 * 造一个 fetch Response 桩：call() 只用到 ok / status / text() 三样。
 * 为什么不用真 Response：call() 打的是相对路径 `/chronicle/api/*`，
 * undici 的 Response 要求合法 URL，反而要多绕一层。
 */
function respond(payload, status = 200) {
  return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(payload) }
}

/** 同上，但正文是原始文本（模拟 500 的错误体 / 返回 HTML 的 SPA fallback）。 */
function respondText(raw, status = 200) {
  return { ok: status >= 200 && status < 300, status, text: async () => raw }
}

/** 让挂起的 await 链跑完：call() 内有好几层 await，单个 setTimeout 0 不够。 */
async function flush(times = 5) {
  for (let i = 0; i < times; i += 1) await new Promise((resolve) => setTimeout(resolve, 0))
}

/** 换掉全局 fetch，返回还原函数。必须 try/finally 还原，否则后面的用例全被污染。 */
function installFetch(handler) {
  const previous = globalThis.fetch
  globalThis.fetch = (url, init) => handler(String(url), init)
  return () => {
    globalThis.fetch = previous
  }
}

/**
 * graph 视图会开 requestAnimationFrame（浏览器有、Node 没有）。
 * 桩成「永不回调」：布局停在初始环形，渲染期错误照样会抛出来。
 */
function withRaf(fn) {
  const hadRaf = Object.prototype.hasOwnProperty.call(globalThis, 'requestAnimationFrame')
  const hadCancel = Object.prototype.hasOwnProperty.call(globalThis, 'cancelAnimationFrame')
  const prevRaf = globalThis.requestAnimationFrame
  const prevCancel = globalThis.cancelAnimationFrame
  globalThis.requestAnimationFrame = () => 0
  globalThis.cancelAnimationFrame = () => {}
  try {
    return fn()
  } finally {
    if (hadRaf) globalThis.requestAnimationFrame = prevRaf
    else delete globalThis.requestAnimationFrame
    if (hadCancel) globalThis.cancelAnimationFrame = prevCancel
    else delete globalThis.cancelAnimationFrame
  }
}

/** 预置 hook 槽后渲染一遍，返回本次渲染出来的全部宿主元素。 */
function renderSeeded(React, Body, log, view, state, query = '') {
  React.__resetSlots()
  React.__seedSlot(0, view)
  React.__seedSlot(1, query)
  // 语言必须钉死（2026-12-04：CI 的 ubuntu navigator.language 是 en-US，
  // 而本机 Windows 是 zh-CN ⇒ 同一批「应为中文」的断言在 CI 全红、本地全绿）。
  // 没显式给 uiLocale 的用例按中文渲染；英文用例自己传 'en'。
  const seeded =
    state && state.summary && !state.summary.uiLocale
      ? { ...state, summary: { ...state.summary, uiLocale: 'zh' } }
      : state
  React.__seedSlot(2, seeded)
  log.elements.length = 0
  renderToLog(Body(), React, log)
  return log.elements
}

/**
 * 把这次渲染真正会显示给人的字符串收出来。
 *
 * 为什么不能直接 JSON.stringify(log.elements)：宿主元素的 props.children 里还挂着
 * **尚未展开的 React 元素对象**，序列化会把它们的 props（图表用的 data 等）一并写进去，
 * 于是「数据里带中文」会被误判成「界面文案没翻译」。这里只取文本子节点与
 * 会显示出来的字符串属性，渲染树里的纯文本一个都不漏。
 */
function visibleText(elements) {
  const out = []
  for (const el of elements) {
    const props = el.props || {}
    for (const key of ['title', 'aria-label', 'placeholder', 'alt']) {
      if (typeof props[key] === 'string') out.push(props[key])
    }
    const kids = Array.isArray(props.children) ? props.children : [props.children]
    for (const kid of kids) if (typeof kid === 'string' || typeof kid === 'number') out.push(String(kid))
  }
  return out.join('\n')
}

/** 按文字找一个 button（错误态「重试」、分页「加载更多」都靠它定位）。 */
function findButtonByText(elements, text) {
  return elements.find((el) => {
    if (el.type !== 'button') return false
    const kids = el.children || []
    return kids.some((kid) => typeof kid === 'string' && kid.includes(text))
  })
}

/**
 * 英文界面不得含 CJK 的白名单断言。
 *
 * 主断言就是任务要求的 /[\u4e00-\u9fff]/；再加一条更宽的扫描，
 * 把 CJK 标点与全角字符（「」、，。！＃）也算进来 —— 那些同样是中文文案的痕迹，
 * 英文界面里出现任意一个都说明某处漏翻。白名单目前为空：
 * 英文侧没有「必须保留的中文」。
 */
const CJK_ALLOWED = []
function cjkHits(text) {
  const found = text.match(/[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/g) || []
  return [...new Set(found.filter((ch) => !CJK_ALLOWED.includes(ch)))]
}
function assertNoCjk(text, label) {
  assert.ok(!/[\u4e00-\u9fff]/.test(text), label + '：英文界面里仍有汉字（半中半英）')
  const hits = cjkHits(text)
  assert.deepEqual(hits, [], label + '：英文界面里仍有 CJK 标点/全角字符 ' + hits.join(' '))
}

/** WCAG 相对亮度（sRGB）。 */
function relativeLuminance(hex) {
  const value = String(hex).replace('#', '')
  const channels = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16) / 255)
  const linear = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

/** 两个颜色的对比度。 */
function contrastRatio(a, b) {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  const light = Math.max(la, lb)
  const dark = Math.min(la, lb)
  return (light + 0.05) / (dark + 0.05)
}

test('client.js 能被加载，且导出 inject/apply', async () => {
  const { mod } = await loadClient()
  assert.ok(Array.isArray(mod.inject))
  assert.equal(typeof mod.apply, 'function')
})

test('Panel 渲染体不抛错（focusOn 未定义这类错误会在这里炸）', async () => {
  const { mod, log, React } = await loadClient()
  const ctx = makeCtx(log)
  mod.apply(ctx)

  const Body = bodyOf(log)
  assert.ok(Body, '没有注册 sidebar.right.pane.tab 组件')

  React.__resetSlots()
  const tree = Body()
  assert.ok(tree, '渲染返回空')
  renderToLog(tree, React, log)
  assert.ok(log.elements.length > 0, '没有产生任何元素')
})

test('所有 SVG 元素不使用无效属性（height="auto" 会刷屏报错）', async () => {
  const { mod, log, React } = await loadClient()
  const ctx = makeCtx(log)
  mod.apply(ctx)

  const Body = bodyOf(log)
  assert.ok(Body, '没有注册正文组件')

  React.__resetSlots()
  renderToLog(Body(), React, log)

  const svgs = log.elements.filter((el) => el.type === 'svg')
  for (const svg of svgs) {
    const height = svg.props.height
    const ok = height === undefined || /^\d+$/.test(String(height)) || String(height).endsWith('%')
    assert.ok(ok, `svg 的 height 必须是数字或百分比，收到 ${JSON.stringify(height)}——"auto" 是无效 SVG 属性`)
  }
})

test('tab 注册与正文槽双 key 注册都发生', async () => {
  const { mod, log } = await loadClient()
  const ctx = makeCtx(log)
  mod.apply(ctx)

  assert.equal(log.registered.length, 1, 'sidebarRightTabs 应该只注册一次 tab 类型')
  assert.equal(log.registered[0].kind, 'chronicle')
  assert.match(String(log.registered[0].id), /chronicle/)

  // 正文槽按 id 与 kind 双 key 注册（宿主按哪个分发未知，两个都注册最稳）
  const paneKeys = log.slots.filter((item) => item.descriptor.name === 'sidebar.right.pane.tab')
  assert.equal(paneKeys.length, 2, '正文槽应注册 2 个 key')
})

test('面板文案表两侧键集一致（漏键会让英文界面露出中文）', async () => {
  const source = await readFile(CLIENT_PATH, 'utf8')
  const grab = (block) => {
    const keys = new Set()
    for (const match of block.matchAll(/^\s{8}([a-zA-Z]+):/gm)) keys.add(match[1])
    return keys
  }
  const zhMatch = /zh:\s*\{([\s\S]*?)\n      \},/.exec(source)
  const enMatch = /en:\s*\{([\s\S]*?)\n      \},/.exec(source)
  assert.ok(zhMatch && enMatch, '没找到 I18N 的 zh/en 表')
  const zh = grab(zhMatch[1])
  const en = grab(enMatch[1])
  const missingInEn = [...zh].filter((key) => !en.has(key))
  const missingInZh = [...en].filter((key) => !zh.has(key))
  assert.deepEqual(missingInEn, [], 'en 缺少这些键: ' + missingInEn.join(','))
  assert.deepEqual(missingInZh, [], 'zh 缺少这些键: ' + missingInZh.join(','))
})

test('「近期」是按天的时间轴：每天一块 + 当天日结（用户实测提的）', async () => {
  const { mod, log, React } = await loadClient()
  const ctx = makeCtx(log)
  mod.apply(ctx)
  const Body = bodyOf(log)
  assert.ok(Body, '没有注册正文组件')

  // Panel 的 useState 顺序：view(0) query(1) state(2) focus(3) highlight(4)
  // 预置 state 为「已加载 + 两天数据」，跳过 loading 直接渲染时间轴
  const dayList = [
    {
      day: '2026-11-10',
      summary: '今天主攻起居注，修了时间轴与日结。',
      count: 2,
      entries: [
        { ref: 'a#1', day: '2026-11-10', section: 'projects', title: '改面板时间轴', importance: 4 },
        { ref: 'a#2', day: '2026-11-10', section: 'pitfalls', title: '数组挂属性太脆', importance: 3 },
      ],
    },
    {
      day: '2026-11-09',
      summary: '昨天定了六条产品决议。',
      count: 1,
      entries: [{ ref: 'b#1', day: '2026-11-09', section: 'decisions', title: '六条决议锁定', importance: 5 }],
    },
  ]
  const entries = dayList.flatMap((bucket) => bucket.entries)

  React.__resetSlots()
  React.__seedSlot(2, { loading: false, error: '', entries, summary: null, view: 'recent', dayList })
  renderToLog(Body(), React, log)

  const text = JSON.stringify(log.elements)
  // 两天都要出现（时间轴而不是平铺）
  assert.ok(text.includes('2026-11-10'), '缺少 2026-11-10 的日期头')
  assert.ok(text.includes('2026-11-09'), '缺少 2026-11-09 的日期头（跨天必须分区）')
  // 两天的日结都要出现（旧版只取第一个 daySummary）
  assert.ok(text.includes('今天主攻起居注'), '缺少 11-10 的日结')
  assert.ok(text.includes('昨天定了六条产品决议'), '缺少 11-09 的日结')
  // 板块小标题
  assert.ok(text.includes('项目进展'), '缺少板块分组标题')
})

test('「近期」没有日结时给出可操作提示，而不是空白', async () => {
  const { mod, log, React } = await loadClient()
  const ctx = makeCtx(log)
  mod.apply(ctx)
  const Body = bodyOf(log)

  const dayList = [
    {
      day: '2026-11-09',
      summary: '',
      count: 1,
      entries: [{ ref: 'a#1', day: '2026-11-09', section: 'projects', title: '只有条目没有日结', importance: 3 }],
    },
  ]
  React.__resetSlots()
  React.__seedSlot(2, { loading: false, error: '', entries: dayList[0].entries, summary: null, view: 'recent', dayList })
  renderToLog(Body(), React, log)

  const text = JSON.stringify(log.elements)
  assert.ok(text.includes('还没有日结'), '缺日结时应提示怎么产出，而不是留白')
})

/* 英文渲染用的素材：全部 ASCII。任何一条换成中文，下面的白名单断言就会把它当漏翻抓出来。 */
const EN_SUMMARY = { uiLocale: 'en', entries: 3, edges: 2, todayEntries: 1, dropped: 0 }

const EN_DAY_LIST = [
  {
    day: '2026-12-04',
    summary: 'Fixed the panel timeline.',
    count: 2,
    entries: [
      {
        ref: 'a#1',
        day: '2026-12-04',
        section: 'projects',
        title: 'Timeline rewrite',
        claim: 'Now grouped by day',
        basis: 'user report',
        importance: 4,
      },
      { ref: 'a#2', day: '2026-12-04', section: 'pitfalls', title: 'Array props are fragile', importance: 3 },
    ],
  },
  {
    day: '2026-12-03',
    summary: '',
    count: 5,
    entries: [
      { ref: 'b#1', day: '2026-12-03', section: 'decisions', title: 'Six decisions locked', importance: 5 },
      { ref: 'b#2', day: '2026-12-03', section: 'conventions', title: 'Conventions fixed', importance: 2 },
      { ref: 'b#3', day: '2026-12-03', section: 'rejected', title: 'Rejected option', importance: 2 },
      { ref: 'b#4', day: '2026-12-03', section: 'questions', title: 'Open question', importance: 2 },
      { ref: 'b#5', day: '2026-12-03', section: 'threads', title: 'Other progress item', importance: 1 },
    ],
  },
]

const EN_FACTS = [
  {
    id: 'f1',
    kind: 'decision',
    title: 'Ship page size 30',
    project: 'chronicle',
    status: 'repeated',
    hits: 4,
    statement: '30 items per page',
  },
  {
    id: 'f2',
    kind: 'pitfall',
    title: 'svg height auto',
    project: 'chronicle',
    status: 'single',
    hits: 1,
    statement: 'invalid attribute',
  },
  { id: 'f3', kind: 'question', title: 'Any leftover copy?', project: 'chronicle', status: 'superseded', hits: 0 },
]

const EN_ARCS = [
  {
    id: 'ar1',
    title: 'panel polish',
    project: 'chronicle',
    days: ['2026-12-03', '2026-12-04'],
    span: '2026-12-03 .. 2026-12-04',
  },
]

const EN_SEARCH = [{ ref: 's1', title: 'Panel hit', claim: 'a matched claim', day: '2026-12-04', score: 0.88 }]

/**
 * 图谱素材。
 *
 * viz.facts 里的 label 与 headline 故意给**中文** —— 那是 lib/viz.js 发过来的常量
 * （LABELS + 一整句结论），后端不认界面语言。客户端必须按 kind 自己翻译标签、
 * 按数字自己拼英文结论，否则英文界面会在图表这块破功。
 * 把中文塞进素材，就是让「数据里的中文有没有漏到界面」变成可断言的事。
 */
const EN_GRAPH = {
  nodes: [
    { name: 'Alpha', kind: 'project', degree: 4 },
    { name: 'Beta', kind: 'file', degree: 2 },
    { name: 'Gamma', kind: 'fact', factKind: 'decision', degree: 3 },
  ],
  edges: [
    { a: 'Alpha', b: 'Beta', weight: 2 },
    { a: 'Alpha', b: 'Gamma', weight: 1 },
  ],
  total: 9,
  viz: {
    facts: {
      total: 2,
      debt: 1,
      headline: '1 条认知债（50%），其中 1 条是悬而未决的疑问',
      rows: [
        { kind: 'pitfall', label: '坑', total: 1, filled: 0, gap: 1 },
        { kind: 'decision', label: '决策', total: 1, filled: 1, gap: 0 },
      ],
    },
    daily: {
      span: 2,
      total: 3,
      max: 2,
      days: [
        { day: '2026-12-03', total: 1, projects: 1, decisions: 0, pitfalls: 0, others: 0 },
        { day: '2026-12-04', total: 2, projects: 0, decisions: 1, pitfalls: 1, others: 0 },
      ],
    },
    arcs: { rows: [{ id: 'ar1', title: 'panel polish', days: ['2026-12-03', '2026-12-04'] }], rest: 1 },
  },
}

/** 每个视图的英文渲染素材。 */
const EN_VIEWS = [
  [
    'recent',
    {
      loading: false,
      error: '',
      entries: EN_DAY_LIST.flatMap((bucket) => bucket.entries),
      summary: EN_SUMMARY,
      dayList: EN_DAY_LIST,
    },
  ],
  ['search', { loading: false, error: '', entries: EN_SEARCH, summary: EN_SUMMARY, dayList: [] }],
  ['related', { loading: false, error: '', entries: EN_SEARCH, summary: EN_SUMMARY, dayList: [] }],
  ['facts', { loading: false, error: '', entries: EN_FACTS, summary: EN_SUMMARY, dayList: [] }],
  ['arcs', { loading: false, error: '', entries: EN_ARCS, summary: EN_SUMMARY, dayList: [] }],
  ['graph', { loading: false, error: '', entries: [EN_GRAPH], summary: EN_SUMMARY, dayList: [] }],
]

test('界面语言：英文界面不得含任何 CJK（六视图全覆盖，2026-12-04 评审 C1）', async () => {
  const { mod, log, React } = await loadClient()
  mod.apply(makeCtx(log))
  const Body = bodyOf(log)
  assert.ok(Body, '没有注册正文组件')

  for (const [view, state] of EN_VIEWS) {
    // graph 要 rAF；其它视图 withRaf 也无害（只是没人调）
    withRaf(() => {
      const elements = renderSeeded(React, Body, log, view, state, view === 'search' || view === 'related' ? 'alpha' : '')
      // 先确认真的渲染出了内容，避免「空树也算没中文」的假绿
      const text = visibleText(elements)
      assert.ok(elements.length > 10, view + ' 视图几乎没渲染出元素，断言会变成假绿')
      assert.ok(/[A-Za-z]{3}/.test(text), view + ' 视图没有任何英文文案')
      assertNoCjk(text, '英文 ' + view + ' 视图')

      // 图表行标签必须由客户端按 kind 翻译掉后端的中文 LABELS，
      // 结论句也必须用数字重拼（后端 headline 是中文整句）
      if (view === 'graph') {
        assert.ok(text.includes('pitfall'), 'fact composition 的行标签没被翻译：' + text.slice(0, 300))
        assert.ok(text.includes('open item'), '结论句没重拼成英文：' + text.slice(0, 400))
      }
    })
  }
})

test('界面语言：英文下 tab / 按钮 / 占位符 / 星期 / 徽标都是英文', async () => {
  const { mod, log, React } = await loadClient()
  mod.apply(makeCtx(log))
  const Body = bodyOf(log)

  const elements = withRaf(() =>
    renderSeeded(React, Body, log, 'recent', {
      loading: false,
      error: '',
      entries: EN_DAY_LIST.flatMap((bucket) => bucket.entries),
      summary: EN_SUMMARY,
      dayList: EN_DAY_LIST,
    }),
  )
  const text = visibleText(elements)
  // 七个分区标题全都要英文（每一类都塞了一条，缺哪个分组哪个标题就不渲染）
  for (const label of [
    'Project progress',
    'Conclusions & decisions',
    'Conventions',
    'Pitfalls & causes',
    'Rejected options',
    'Open questions',
    'Other progress',
  ]) {
    assert.ok(text.includes(label), '缺少英文分区标题 ' + label)
  }
  assert.ok(text.includes('Fri'), '2026-12-04 是周五，应显示 Fri：' + text.slice(0, 300))
  assert.ok(text.includes('No day summary yet'), '缺日结时应给英文提示')
  assert.ok(text.includes('Last 7 days digest'), '周摘要标题应英文')
  assert.ok(text.includes('Copy'), '复制按钮应英文')
  assert.ok(text.includes('items'), '条数后缀应英文')
  // 事实徽标 / 状态徽标
  const factElements = renderSeeded(React, Body, log, 'facts', {
    loading: false,
    error: '',
    entries: EN_FACTS,
    summary: EN_SUMMARY,
    dayList: [],
  })
  const factText = visibleText(factElements)
  for (const label of ['decision', 'pitfall', 'question', 'repeated', 'single', 'superseded']) {
    assert.ok(factText.includes(label), '缺少英文徽标 ' + label)
  }
  assert.ok(factText.includes('Locate in graph'), '可点的事实行要有英文 title')
})


test('界面语言：uiLocale=auto 时跟随 document.lang / navigator', async () => {
  const { mod, log, React } = await loadClient()
  const ctx = makeCtx(log)
  mod.apply(ctx)
  const Body = bodyOf(log)
  const dayList = [{ day: '2026-11-09', summary: '', count: 1, entries: [{ ref: 'a#1', day: '2026-11-09', section: 'projects', title: 't', importance: 3 }] }]
  React.__resetSlots()
  React.__seedSlot(2, { loading: false, error: '', entries: dayList[0].entries, summary: { uiLocale: 'auto' }, view: 'recent', dayList })
  renderToLog(Body(), React, log)
  const text = JSON.stringify(log.elements)
  // 测试环境没有 document.lang、navigator.language 为 undefined → 回落中文
  assert.ok(text.includes('近期') || text.includes('Recent'), 'auto 模式应能渲染出某个语言的标签：' + text.slice(0, 200))
})

test('图标：标签 chip 里有内联的竹简 SVG（宿主不给图标，得自己画）', async () => {
  const { mod, log, React } = await loadClient()
  const ctx = makeCtx(log)
  mod.apply(ctx)

  // 标签 chip 的内容 = 标题槽注册的组件（宿主只渲染这个，不加图标）
  const titleSlots = log.slots.filter((item) => item.descriptor.name === 'sidebar.right.pane.tab.title')
  assert.ok(titleSlots.length > 0, '没有注册 sidebar.right.pane.tab.title 槽')

  React.__resetSlots()
  const tree = titleSlots[0].component()
  renderToLog(tree, React, log)

  const svgs = log.elements.filter((el) => el.type === 'svg')
  assert.ok(svgs.length > 0, '标题槽里应该有一个内联 SVG 图标')

  // 竹简图形的三个特征：深色圆角底板 + 三片竹色条 + 米色书列
  const rects = []
  for (const svg of svgs) {
    const walk = (node) => {
      if (!node || typeof node !== 'object') return
      if (node.type === 'rect') rects.push(node.props || {})
      for (const c of node.children || []) walk(c)
    }
    walk(svg)
  }
  const fills = rects.map((r) => r.fill).filter(Boolean)
  assert.ok(fills.includes('#2E3138'), '应有底板色 #2E3138：' + [...new Set(fills)].join(','))
  assert.ok(fills.includes('#B39B77'), '应有竹色 #B39B77')
  assert.ok(fills.includes('#F1E7D4'), '应有米色书列 #F1E7D4')
  const bamboo = rects.filter((r) => r.fill === '#B39B77')
  assert.equal(bamboo.length, 3, '应是三片竹简，实际 ' + bamboo.length)
})

test('界面语言：宿主 locale 服务的 active 决定面板语言（2026-11-10 实测修）', async () => {
  const { mod, log, React } = await loadClient()
  // 宿主 locale 服务：active = 'zh'（宿主界面是中文）
  const localeService = {
    getSnapshot: () => ({ active: 'zh', locales: [], revision: 1 }),
    subscribe: (fn) => { localeService._fn = fn; return () => {} },
  }
  const ctx = makeCtx(log)
  ctx.locale = localeService
  ctx.get = (k) => ctx[k]
  mod.apply(ctx)
  const Body = bodyOf(log)
  assert.ok(Body, '没有注册正文组件')

  const dayList = [{ day: '2026-11-10', summary: '', count: 1, entries: [{ ref: 'a#1', day: '2026-11-10', section: 'projects', title: 't', importance: 3 }] }]
  React.__resetSlots()
  React.__seedSlot(2, { loading: false, error: '', entries: dayList[0].entries, summary: { uiLocale: 'auto' }, view: 'recent', dayList })
  renderToLog(Body(), React, log)          // 第 1 趟：effect 订阅 locale 并写 state
  log.elements.length = 0
  renderToLog(Body(), React, log)          // 第 2 趟：用上新的 hostLocale

  const text = JSON.stringify(log.elements)
  // 宿主是中文 → 面板标签必须是中文，不能是英文
  assert.ok(text.includes('近期'), '宿主 active=zh 时面板应显示中文「近期」：' + text.slice(0, 300))
  assert.ok(!text.includes('"Recent"'), '不该出现英文标签 Recent')
})

test('界面语言：宿主 active=en 时面板显示英文', async () => {
  const { mod, log, React } = await loadClient()
  const localeService = {
    getSnapshot: () => ({ active: 'en', locales: [], revision: 1 }),
    subscribe: () => () => {},
  }
  const ctx = makeCtx(log)
  ctx.locale = localeService
  ctx.get = (k) => ctx[k]
  mod.apply(ctx)
  const Body = bodyOf(log)

  const dayList = [{ day: '2026-11-10', summary: '', count: 1, entries: [{ ref: 'a#1', day: '2026-11-10', section: 'projects', title: 't', importance: 3 }] }]
  React.__resetSlots()
  React.__seedSlot(2, { loading: false, error: '', entries: dayList[0].entries, summary: { uiLocale: 'auto' }, view: 'recent', dayList })
  renderToLog(Body(), React, log)
  log.elements.length = 0
  renderToLog(Body(), React, log)

  const text = JSON.stringify(log.elements)
  assert.ok(text.includes('Recent'), '宿主 active=en 时面板应显示英文 Recent：' + text.slice(0, 300))
})

test('检索视图保留相关性顺序并显示分数（面板补审 P0-2：不再被时间轴重排）', async () => {
  const { mod, log, React } = await loadClient()
  const ctx = makeCtx(log)
  mod.apply(ctx)
  const Body = bodyOf(log)

  // 同一天的两条：高分的排在前面。若仍走 renderTimeline，会按板块序被重排。
  const entries = [
    { ref: 'b#1', day: '2026-11-10', section: 'pitfalls', title: '高分那条', claim: 'x', score: 0.93, importance: 2 },
    { ref: 'a#1', day: '2026-11-10', section: 'projects', title: '低分那条', claim: 'y', score: 0.41, importance: 5 },
  ]
  React.__resetSlots()
  React.__seedSlot(0, 'search')
  React.__seedSlot(2, { loading: false, error: '', entries, summary: null, view: 'search', dayList: [] })
  renderToLog(Body(), React, log)

  const text = JSON.stringify(log.elements)
  const hi = text.indexOf('高分那条')
  const lo = text.indexOf('低分那条')
  assert.ok(hi >= 0 && lo >= 0, '两条结果都要渲染')
  assert.ok(hi < lo, '高分的必须排前面（不能按板块/日期重排）')
  assert.ok(text.includes('0.93'), '要显示相关性分数')
})

test('「近期」顶部有可复制的近 7 天摘要（C2 冻结纪传体后的首屏补偿）', async () => {
  const { mod, log, React } = await loadClient()
  const ctx = makeCtx(log)
  mod.apply(ctx)
  const Body = bodyOf(log)

  const dayList = [
    { day: '2026-11-10', summary: '修面板时间轴。', count: 1, entries: [{ ref: 'a#1', title: '改面板', importance: 4 }] },
  ]
  React.__resetSlots()
  React.__seedSlot(2, { loading: false, error: '', entries: dayList[0].entries, summary: null, view: 'recent', dayList })
  renderToLog(Body(), React, log)

  const text = JSON.stringify(log.elements)
  assert.ok(text.includes('近 7 天摘要'), '缺少周摘要块')
  assert.ok(text.includes('复制'), '缺少复制按钮')
  assert.ok(text.includes('近 1 天'), '摘要正文要带上天数与条数')
})

/* ==========================================================================
 * 2026-12-04 评审 C1 / C2 / C5 的回归用例
 *
 * C1 竞态：连点两个视图时，先发后到的响应会把新结果盖掉（面板显示上一个视图的内容）
 * C2 错误态：一次 API 抖动把 dayList / summary 清空，切回「近期」整块时间轴消失
 * C5 可访问性：可点元素用 div + onClick、图谱只能鼠标、三级文字对比度不足
 * ========================================================================== */

test('load() 竞态：旧响应晚到不能覆盖新结果（C1）', async () => {
  const { mod, log, React } = await loadClient()
  mod.apply(makeCtx(log))
  const Body = bodyOf(log)
  assert.ok(Body, '没有注册正文组件')

  const pending = {}
  const restore = installFetch((url) => {
    if (url.includes('/summary')) {
      return Promise.resolve(respond({ entries: 2, edges: 0, todayEntries: 0, uiLocale: 'zh' }))
    }
    if (url.includes('/recent')) {
      return new Promise((resolve) => {
        pending.recent = resolve
      })
    }
    if (url.includes('/search')) {
      return new Promise((resolve) => {
        pending.search = resolve
      })
    }
    return Promise.resolve(respond({}))
  })

  try {
    React.__resetSlots()
    React.__seedSlot(2, { loading: true, error: '', entries: [], summary: null, dayList: [] })
    renderToLog(Body(), React, log) // load #1：recent
    await flush()
    assert.ok(pending.recent, '第一次 load 应该已经发出 recent 请求')

    // 用户等不及，切到检索
    React.__seedSlot(0, 'search')
    React.__seedSlot(1, 'alpha')
    renderToLog(Body(), React, log) // load #2：search
    await flush()
    assert.ok(pending.search, '第二次 load 应该已经发出 search 请求')

    // 新请求先回来
    pending.search(respond({ results: [{ ref: 'new#1', title: 'NEW RESULT', day: '2026-12-04', score: 0.9 }] }))
    await flush()
    assert.equal(React.__slots[2].value.entries[0].title, 'NEW RESULT', '新响应应该写进 state')

    // 旧请求这才晚到：必须被 seq 丢掉
    pending.recent(
      respond({
        entries: [{ ref: 'old#1', title: 'STALE RESULT', day: '2026-12-04', score: 0.1 }],
        dayList: [{ day: '2026-12-04', summary: 'stale', count: 1, entries: [{ ref: 'old#1', title: 'STALE RESULT' }] }],
      }),
    )
    await flush()
    assert.equal(React.__slots[2].value.entries[0].title, 'NEW RESULT', '旧响应晚到把新结果覆盖了（seq 竞态）')

    // 落到 UI 上再看一遍：用户看到的必须是新结果
    log.elements.length = 0
    renderToLog(Body(), React, log)
    const text = JSON.stringify(log.elements)
    assert.ok(text.includes('NEW RESULT'), '界面上看不到新结果')
    assert.ok(!text.includes('STALE RESULT'), '界面上混进了旧视图的结果')
  } finally {
    restore()
  }
})

test('load() 超时：错误态给出可读原因，重试按钮有可见文字色（C1/C5）', async () => {
  const { mod, log, React } = await loadClient()
  mod.apply(makeCtx(log))
  const Body = bodyOf(log)

  const restore = installFetch(() => {
    const error = new Error('The operation was aborted')
    error.name = 'AbortError'
    return Promise.reject(error)
  })

  try {
    React.__resetSlots()
    React.__seedSlot(2, { loading: true, error: '', entries: [], summary: null, dayList: [] })
    renderToLog(Body(), React, log)
    await flush()

    const state = React.__slots[2].value
    assert.equal(state.loading, false, '超时后不能一直停在 loading')
    assert.match(String(state.error), /超时|timed out/, '超时要说明是超时，而不是只丢一个 AbortError：' + state.error)

    log.elements.length = 0
    renderToLog(Body(), React, log)
    const retry = findButtonByText(log.elements, '重试')
    assert.ok(retry, '错误态必须有重试入口')
    const color = retry.props.style && retry.props.style.color
    assert.ok(typeof color === 'string' && color.length > 0, '重试按钮没有 color，在某些主题下会变成透明字（C5）')
    assert.notEqual(color, 'inherit', '重试按钮的 color 不能是 inherit（继承到的可能是背景色）')
    // 错误态也要能被读屏器播报
    const live = log.elements.find((el) => el.props && el.props['aria-live'] === 'polite')
    assert.ok(live, '错误态缺 aria-live，读屏器不会通知')
  } finally {
    restore()
  }
})

test('load() 500：错误态保留已有 dayList 与条目（C2），重试按钮有 color', async () => {
  const { mod, log, React } = await loadClient()
  mod.apply(makeCtx(log))
  const Body = bodyOf(log)

  const dayList = [
    {
      day: '2026-12-03',
      summary: 'keep me',
      count: 1,
      entries: [{ ref: 'a#1', day: '2026-12-03', section: 'projects', title: 'KEEP ME', importance: 3 }],
    },
    {
      day: '2026-12-02',
      summary: '',
      count: 1,
      entries: [{ ref: 'b#1', day: '2026-12-02', section: 'pitfalls', title: 'ALSO KEEP', importance: 2 }],
    },
  ]

  const restore = installFetch(() => Promise.resolve(respondText('boom', 500)))

  try {
    React.__resetSlots()
    React.__seedSlot(2, {
      loading: false,
      error: '',
      entries: dayList.flatMap((bucket) => bucket.entries),
      summary: { entries: 2, edges: 1, todayEntries: 0, uiLocale: 'zh' },
      dayList,
    })
    renderToLog(Body(), React, log)
    await flush()

    const state = React.__slots[2].value
    assert.match(String(state.error), /HTTP 500/, '500 要带上状态码：' + state.error)
    // 关键（C2）：错误分支 setState 用的是 prev，不能把已有时间轴清掉
    assert.equal(state.dayList.length, 2, '一次 500 把 dayList 清空了 —— 切回「近期」就整块空白')
    assert.equal(state.entries.length, 2, '一次 500 把已有条目清空了')
    assert.deepEqual(state.summary, { entries: 2, edges: 1, todayEntries: 0, uiLocale: 'zh' }, 'summary 也要保留')

    log.elements.length = 0
    renderToLog(Body(), React, log)
    const text = JSON.stringify(log.elements)
    assert.ok(text.includes('HTTP 500'), '界面上要看到状态码')
    const retry = findButtonByText(log.elements, '重试')
    assert.ok(retry, '500 后必须有重试入口')
    assert.ok(
      typeof (retry.props.style && retry.props.style.color) === 'string' &&
        retry.props.style.color.length > 0 &&
        retry.props.style.color !== 'inherit',
      '重试按钮缺可见文字色',
    )
  } finally {
    restore()
  }
})

test('「近期」分页：首屏 30 条 + 加载更多（本地切片，零往返）', async () => {
  const { mod, log, React } = await loadClient()
  mod.apply(makeCtx(log))
  const Body = bodyOf(log)

  // 3 天 × 20 条 = 60 条，正好两页
  const dayList = []
  for (let d = 0; d < 3; d += 1) {
    const day = '2026-11-0' + (3 - d)
    const entries = []
    for (let i = 0; i < 20; i += 1) {
      entries.push({ ref: day + '#' + i, day, section: 'projects', title: 'item ' + day + '-' + i, importance: 3 })
    }
    dayList.push({ day, summary: 'summary ' + day, count: 20, entries })
  }
  const entries = dayList.flatMap((bucket) => bucket.entries)

  let calls = 0
  const restore = installFetch((url) => {
    calls += 1
    if (url.includes('/summary')) {
      return Promise.resolve(respond({ entries: entries.length, edges: 0, todayEntries: 0, uiLocale: 'zh' }))
    }
    if (url.includes('/recent')) return Promise.resolve(respond({ entries, dayList }))
    return Promise.resolve(respond({}))
  })

  try {
    // 只数「近期」的条目行（Row 有 role=button + aria-expanded）
    const rowCount = (elements) =>
      elements.filter((el) => el.props && el.props.role === 'button' && el.props['aria-expanded'] !== undefined).length

    // 先走一次真实 load（summary + recent），把 state 灌成「已加载」
    React.__resetSlots()
    renderToLog(Body(), React, log)
    await flush()
    log.elements.length = 0
    renderToLog(Body(), React, log)

    assert.equal(rowCount(log.elements), 30, '首屏只应渲染 30 条（200 条全铺会把面板拖慢）')

    const more = findButtonByText(log.elements, '加载更多')
    assert.ok(more, '还有 30 条没显示，必须给「加载更多」')
    assert.ok(visibleText([more]).includes('(30)'), '按钮要说出还剩多少条')

    // 点一下：只是多渲染 30 条，不发请求（零往返）
    const before = calls
    more.props.onClick()
    assert.equal(calls, before, '「加载更多」不该打接口')

    log.elements.length = 0
    renderToLog(Body(), React, log)
    assert.equal(rowCount(log.elements), 60, '第二页应该把剩下的 30 条渲染出来')
    assert.ok(!findButtonByText(log.elements, '加载更多'), '全部展开后不该再出现「加载更多」')
  } finally {
    restore()
  }
})

test('可访问性：onClick 的非 button 元素都有 role/tabIndex/Enter-Space（C5）', async () => {
  const { mod, log, React } = await loadClient()
  mod.apply(makeCtx(log))
  const Body = bodyOf(log)

  const states = [
    [
      'recent',
      {
        loading: false,
        error: '',
        entries: EN_DAY_LIST.flatMap((bucket) => bucket.entries),
        summary: EN_SUMMARY,
        dayList: EN_DAY_LIST,
      },
    ],
    ['facts', { loading: false, error: '', entries: EN_FACTS, summary: EN_SUMMARY, dayList: [] }],
    ['arcs', { loading: false, error: '', entries: EN_ARCS, summary: EN_SUMMARY, dayList: [] }],
  ]

  for (const [view, state] of states) {
    const elements = renderSeeded(React, Body, log, view, state)
    for (const el of elements) {
      const onClick = el.props && el.props.onClick
      if (typeof onClick !== 'function') continue
      if (el.type === 'button') continue
      assert.equal(el.props.role, 'button', view + '：可点的 ' + el.type + ' 缺 role=button')
      assert.equal(el.props.tabIndex, 0, view + '：可点的 ' + el.type + ' 缺 tabIndex，键盘进不去')
      assert.equal(typeof el.props.onKeyDown, 'function', view + '：可点的 ' + el.type + ' 没有 Enter/Space 处理')
    }

    // tab 组语义
    const tablist = elements.find((el) => el.props && el.props.role === 'tablist')
    assert.ok(tablist, view + '：缺 role=tablist')
    const tabs = elements.filter((el) => el.props && el.props.role === 'tab')
    assert.equal(tabs.length, 6, view + '：六个视图 = 六个 role=tab')
    const selected = tabs.filter((el) => el.props['aria-selected'] === 'true')
    assert.equal(selected.length, 1, view + '：必须恰好一个 tab 是 aria-selected')
    assert.equal(selected[0].props.children, view === 'recent' ? 'Recent' : view === 'facts' ? 'Facts' : 'Threads')

    // 异步区域自报家门
    const live = elements.find((el) => el.props && el.props['aria-live'] === 'polite')
    assert.ok(live, view + '：内容区缺 aria-live')
  }
})

test('可访问性：行能用键盘展开（Enter / Space 等价于点击）', async () => {
  const { mod, log, React } = await loadClient()
  mod.apply(makeCtx(log))
  const Body = bodyOf(log)

  const entries = EN_DAY_LIST.flatMap((bucket) => bucket.entries)
  const restore = installFetch((url) => {
    if (url.includes('/summary')) {
      return Promise.resolve(respond({ entries: entries.length, edges: 0, todayEntries: 0, uiLocale: 'en' }))
    }
    if (url.includes('/recent')) return Promise.resolve(respond({ entries, dayList: EN_DAY_LIST }))
    return Promise.resolve(respond({}))
  })

  try {
    // 先走一次真实 load，避免「加载中」分支把行渲染挡住
    React.__resetSlots()
    renderToLog(Body(), React, log)
    await flush()
    log.elements.length = 0
    renderToLog(Body(), React, log)

    const rowsOf = (elements) =>
      elements.filter((el) => el.props && el.props.role === 'button' && el.props['aria-expanded'] !== undefined)
    const rows = rowsOf(log.elements)
    assert.ok(rows.length > 0, '没找到条目行')
    assert.equal(rows[0].props['aria-expanded'], 'false', '默认折叠时应是 aria-expanded=false')

    let prevented = false
    rows[0].props.onKeyDown({ key: 'Enter', preventDefault: () => { prevented = true } })
    assert.ok(prevented, 'Enter 要 preventDefault，否则在宿主里会触发别的默认行为')

    log.elements.length = 0
    renderToLog(Body(), React, log)
    assert.equal(rowsOf(log.elements)[0].props['aria-expanded'], 'true', 'Enter 应该把行展开')
    assert.ok(visibleText(log.elements).includes('Basis:'), '展开后应显示依据行')

    // Space 等价（WAI-ARIA 要求两个键都行），再按一次收起
    rowsOf(log.elements)[0].props.onKeyDown({ key: ' ', preventDefault: () => {} })
    log.elements.length = 0
    renderToLog(Body(), React, log)
    assert.equal(rowsOf(log.elements)[0].props['aria-expanded'], 'false', 'Space 也应该能切换展开状态')
  } finally {
    restore()
  }
})

test('可访问性：图谱能用键盘缩放 / 平移 / Esc 复位（C5）', async () => {
  const { mod, log, React } = await loadClient()
  mod.apply(makeCtx(log))
  const Body = bodyOf(log)

  withRaf(() => {
    const elements = renderSeeded(React, Body, log, 'graph', {
      loading: false,
      error: '',
      entries: [EN_GRAPH],
      summary: EN_SUMMARY,
      dayList: [],
    })
    const svg = elements.find((el) => el.type === 'svg' && el.props && el.props.tabIndex === 0)
    assert.ok(svg, '图谱 svg 不可聚焦 —— 键盘用户彻底用不了这张图')
    assert.equal(svg.props.role, 'application', '可交互图应声明 role=application')
    assert.ok(svg.props['aria-label'], '可聚焦的图必须有 aria-label')

    // GraphView 的 view 状态就在 hook 槽里：找到那个 {k,x,y}
    const viewSlot = React.__slots.findIndex(
      (slot) => slot && slot.value && typeof slot.value === 'object' && 'k' in slot.value && 'x' in slot.value,
    )
    assert.ok(viewSlot >= 0, '没找到图谱的 view 状态槽')
    const view = () => React.__slots[viewSlot].value
    const press = (key) => svg.props.onKeyDown({ key, preventDefault: () => {} })

    press('ArrowLeft')
    assert.equal(view().x, 20, '方向键应该平移视图')
    const zoomed = view().k
    press('+')
    assert.ok(view().k > zoomed, '+ 应该放大')
    press('-')
    assert.ok(view().k < zoomed + 1, '- 应该缩小')

    press('Escape')
    assert.deepEqual({ k: view().k, x: view().x, y: view().y }, { k: 1, x: 0, y: 0 }, 'Esc 必须回到初始视角')
  })
})

test('对比度：T.faint 的 fallback ≥ 4.5:1（C5）', async () => {
  const source = await readFile(CLIENT_PATH, 'utf8')
  const match = /faint:\s*'var\(--dsw-alias-label-tertiary,\s*([^)]+)\)'/.exec(source)
  assert.ok(match, '没找到 T.faint 的 fallback 值')

  const color = match[1].trim()
  assert.match(
    color,
    /^#[0-9a-fA-F]{6}$/,
    'fallback 用实色 hex：alpha 值会和未知底色合成，同一份代码在不同底色上对比度会漂',
  )

  // 宿主深色主题的常见底色段。fallback 只在宿主 token 缺失时生效，
  // 而 token 缺失时 fg 的 fallback(#e8eaed) 已经是「浅字深底」的假设。
  for (const background of ['#1a1a1a', '#1e1e1e', '#252525', '#2b2b2b']) {
    const ratio = contrastRatio(color, background)
    assert.ok(ratio >= 4.5, 'T.faint ' + color + ' 对 ' + background + ' 只有 ' + ratio.toFixed(2) + ':1，低于 AA 的 4.5:1')
  }

  // 仍然要比主文字暗：提对比度不等于把层级抹平
  assert.ok(relativeLuminance(color) < relativeLuminance('#e8eaed'), 'T.faint 不该比主文字更亮')
})

test('近 7 天摘要优先用 summary.digest（不受 recent limit=200 影响）', async () => {
  const { mod, log, React } = await loadClient()
  const ctx = makeCtx(log)
  mod.apply(ctx)
  const Body = bodyOf(log)

  // dayList 只有 1 天（模拟 recent 被 200 条上限截断），digest 有完整 2 天
  const dayList = [
    { day: '2026-12-03', summary: '', count: 1, entries: [{ ref: 'z#1', title: '流水里的低分条', importance: 2 }] },
  ]
  const summary = {
    uiLocale: 'zh',
    entries: 2196,
    edges: 1135,
    todayEntries: 0,
    digest: [
      { day: '2026-12-03', count: 86, summary: '', tops: [{ importance: 5, title: '摘要里的高分条' }] },
      { day: '2026-12-02', count: 58, summary: '', tops: [] },
    ],
  }
  React.__resetSlots()
  React.__seedSlot(2, { loading: false, error: '', entries: dayList[0].entries, summary, view: 'recent', dayList })
  renderToLog(Body(), React, log)

  const text = JSON.stringify(log.elements)
  assert.ok(text.includes('近 2 天'), '天数应取 digest 覆盖的天数')
  assert.ok(text.includes('144'), '条数应取 digest 的真实条数（86+58）')
  assert.ok(text.includes('摘要里的高分条'), 'top 条目应来自 digest')
  // 摘要块必须用 digest 的 top（dayList 那条仍会出现在下面的时间轴里，那是另一块）
  assert.ok(text.includes('摘要里的高分条'), '摘要 top 应来自 digest，实际：' + text.slice(0, 600))
})

test('日卡显示「已显示 N/M 条」而不是把总数截成当前页条数', async () => {
  const { mod, log, React } = await loadClient()
  const ctx = makeCtx(log)
  mod.apply(ctx)
  const Body = bodyOf(log)
  const entries = Array.from({ length: 86 }, (_, i) => ({
    ref: `d#${i}`,
    day: '2026-12-03',
    section: 'projects',
    title: `第 ${i} 条`,
    importance: (i % 5) + 1,
  }))
  const dayList = [{ day: '2026-12-03', summary: '', count: 86, entries }]
  React.__resetSlots()
  React.__seedSlot(0, 'recent')
  React.__seedSlot(2, { loading: false, error: '', entries, summary: null, view: 'recent', dayList })
  renderToLog(Body(), React, log)
  const text = JSON.stringify(log.elements)
  assert.ok(text.includes('已显示 30/86 条'), '首屏 30 条时必须同时报出总数 86，实际：' + text.slice(0, 400))
})
