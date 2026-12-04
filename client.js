/**
 * dsh-chronicle · 起居注 —— Client 半边（右侧栏面板）
 *
 * 六个视图共用 Host 的只读 JSON API（`/chronicle/api/*`）。
 * 面板只读：没有编辑、没有删除、没有收口按钮（规划 §11.5）。
 *
 * v0.5.1 修了两处**接口形状猜错**（不是逻辑错）：
 *   ① 令牌名：宿主里没有 `--dsw-alias-text-primary` / `--dsw-alias-bg-l2` / `--dsw-alias-brand`，
 *      正确的是 `--dsw-alias-label-primary` / `--dsw-alias-bg-layer-2` / `--dsw-alias-brand-primary`。
 *      （查 `cordis_inspect_query` client Theme.listTokens 得到的真实清单）
 *   ② 正文槽未知宿主按 `id` 还是 `kind` 分发 ⇒ 两个 key 都注册，谁生效都不会空白。
 */
window.__ModuleLoader__.load({
  id: 'dsh-chronicle',
  factory(require) {
    'use strict'
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback, useRef, useMemo } = React

    const TAG = '[dsh-chronicle]'

    /**
     * 面板文案表。
     *
     * 为什么自带而不挂宿主 locale：宿主 slot 注册的 locale 参数形状没法从
     * app.asar 核实（客户端代码已打包），与其猜一个可能不存在的 API，
     * 不如让插件自己能中英切换 —— 面板里的文字全部走这里。
     */
    const I18N = {
      zh: {
        recent: '近期',
        search: '检索',
        related: '关联',
        facts: '事实',
        arcs: '线索',
        graph: '图谱',
        loading: '读取中…',
        loadingGraph: '载入中…',
        emptyGraph: '还没有实体：收口一次之后才会有图。',
        emptyFacts: '事实库还是空的：收口一次之后才会产出。',
        emptyArcs: '还没有跨天线索：同一件事至少要在两天里出现过。',
        emptyRecent: '还没有记录。',
        emptySearch: '没命中。换个词，或先收口几天。',
        factsHint: '不随日期过期的结论：约定 / 决策 / 坑（含判别信号）',
        arcsHint: '同一件事被追了几天',
        graphHint: '实体关系图：谁和谁一起出现',
        hint: '滚轮缩放 / 拖背景平移 / 拖节点 / 双击复位',
        focus: '聚焦：',
        clear: '清除',
        error: '起居注面板出错：',
        retry: '重试',
        title: '起居注',
        secProjects: '项目进展',
        secDecisions: '结论与决策',
        secConventions: '约定与口径',
        secPitfalls: '坑与根因',
        secRejected: '被否方案',
        secQuestions: '未答问题',
        secThreads: '其余进展',
        wdSun: '周日',
        wdMon: '周一',
        wdTue: '周二',
        wdWed: '周三',
        wdThu: '周四',
        wdFri: '周五',
        wdSat: '周六',
        kindDecision: '决策',
        kindConvention: '约定',
        kindPitfall: '坑',
        kindRejected: '被否',
        kindQuestion: '疑问',
        stSuperseded: '已推翻',
        stRepeated: '复现',
        stSingle: '单次',
        untitled: '(无标题)',
        basisLabel: '依据：',
        locateInGraph: '在关系图里定位',
        importanceTitle: '重要度 {0}/5',
        degrees: '度数 {0}',
        hitsLabel: '命中 {0}',
        nodesEdges: '{0} 节点 / {1} 边',
        graphTruncated: '（全图 {0} 个实体，仅显示度数前 {1}）',
        legendFact: '绿=结论与坑',
        legendProject: '黄=项目',
        legendFile: '褐=文件',
        clearFocus: '取消聚焦',
        graphAria: '实体关系图：方向键平移、加减号缩放、Esc 复位',
        chartFactsHead: '事实构成 · {0} 条',
        gapLabel: '缺口 {0}',
        noGap: '无缺口',
        vizNoDebt: '无认知债：{0} 条事实都带判别信号或重评条件',
        vizDebt: '{0} 条认知债（{1}%）',
        vizDebtQuestion: '，其中 {0} 条是悬而未决的疑问',
        dailyBarsHead: '近 {0} 天 · {1} 条',
        droppedLabel: '丢弃 {0}',
        dayBarTitle: '{0} · {1} 条',
        dayCount: '{0} 条',
        dayCountShown: '已显示 {0}/{1} 条',
        arcChartHead: '跨天线索 · {0}{1}',
        arcRestLabel: '还有 {0} 条未显示',
        arcSpanDays: '跨 {0} 天',
        noDaySummary: '这一天还没有日结（用 llm 档收口那天即可生成）',
        hintSearch: '在上面的框里输入关键词后回车。',
        hintRelated: '在上面的框里输入一个实体名后回车。',
        digestTitle: '近 7 天摘要',
        copy: '复制',
        copied: '已复制',
        copyFailed: '复制失败',
        digestHeader: '近 {0} 天 · 共 {1} 条记录',
        digestDay: '（{0} 条）',
        summaryStats: '共 {0} 条 · {1} 条边 · 今日 {2} 条',
        searchPlaceholder: '关键词 / 实体 / 一句话',
        relatedPlaceholder: '实体名，如 dsh-chronicle',
        searchAction: '查',
        readFailed: '读不到数据：',
        loadMore: '加载更多',
        emptyRecentWithCount: '还没有记录（{0} 条）。说一句「收口今天」，或等收口时刻。',
        errNotJson: '返回的不是 JSON：{0}',
        errTimeout: '请求超时（{0}）：{1}',
      },
      en: {
        recent: 'Recent',
        search: 'Search',
        related: 'Related',
        facts: 'Facts',
        arcs: 'Threads',
        graph: 'Graph',
        loading: 'Loading…',
        loadingGraph: 'Loading…',
        emptyGraph: 'No entities yet — close a day first.',
        emptyFacts: 'Fact library is empty — close a day first.',
        emptyArcs: 'No cross-day threads yet — a thread needs at least two days.',
        emptyRecent: 'Nothing recorded yet.',
        emptySearch: 'No hit. Try other words, or close a few days first.',
        factsHint: 'Conclusions that do not expire: conventions / decisions / pitfalls',
        arcsHint: 'Things that took several days',
        graphHint: 'Entity graph: what shows up together',
        hint: 'wheel=zoom · drag=pan · drag node · double-click=reset',
        focus: 'Focus: ',
        clear: 'clear',
        error: 'Chronicle panel error: ',
        retry: 'Retry',
        title: 'Chronicle',
        secProjects: 'Project progress',
        secDecisions: 'Conclusions & decisions',
        secConventions: 'Conventions',
        secPitfalls: 'Pitfalls & causes',
        secRejected: 'Rejected options',
        secQuestions: 'Open questions',
        secThreads: 'Other progress',
        wdSun: 'Sun',
        wdMon: 'Mon',
        wdTue: 'Tue',
        wdWed: 'Wed',
        wdThu: 'Thu',
        wdFri: 'Fri',
        wdSat: 'Sat',
        kindDecision: 'decision',
        kindConvention: 'convention',
        kindPitfall: 'pitfall',
        kindRejected: 'rejected',
        kindQuestion: 'question',
        stSuperseded: 'superseded',
        stRepeated: 'repeated',
        stSingle: 'single',
        untitled: '(untitled)',
        basisLabel: 'Basis: ',
        locateInGraph: 'Locate in graph',
        importanceTitle: 'Importance {0}/5',
        degrees: 'degree {0}',
        hitsLabel: 'hits {0}',
        nodesEdges: '{0} nodes / {1} edges',
        graphTruncated: ' (of {0} entities, top {1} by degree shown)',
        legendFact: 'green=conclusions',
        legendProject: 'amber=projects',
        legendFile: 'brown=files',
        clearFocus: 'clear focus',
        graphAria: 'Entity graph: arrow keys pan, plus/minus zoom, Esc resets',
        chartFactsHead: 'Fact composition · {0} items',
        gapLabel: 'gap {0}',
        noGap: 'no gap',
        vizNoDebt: 'no cognitive debt: all {0} facts carry a detector or an expiry condition',
        vizDebt: '{0} open item(s) ({1}%)',
        vizDebtQuestion: '; {0} of them are still open questions',
        dailyBarsHead: 'Last {0} days · {1} items',
        droppedLabel: 'dropped {0}',
        dayBarTitle: '{0} · {1} items',
        dayCount: '{0} items',
        dayCountShown: 'showing {0}/{1}',
        arcChartHead: 'Cross-day threads · {0}{1}',
        arcRestLabel: '{0} more not shown',
        arcSpanDays: 'across {0} days',
        noDaySummary: 'No day summary yet — close that day with the llm tier to generate one.',
        hintSearch: 'Type a keyword above and press Enter.',
        hintRelated: 'Type an entity name above and press Enter.',
        digestTitle: 'Last 7 days digest',
        copy: 'Copy',
        copied: 'Copied',
        copyFailed: 'Copy failed',
        digestHeader: 'Last {0} days · {1} records',
        digestDay: ' ({0} items)',
        summaryStats: '{0} items · {1} edges · {2} today',
        searchPlaceholder: 'Keyword / entity / sentence',
        relatedPlaceholder: 'Entity name, e.g. dsh-chronicle',
        searchAction: 'Go',
        readFailed: 'Cannot load data: ',
        loadMore: 'Load more',
        emptyRecentWithCount: 'Nothing recorded yet ({0} items). Say "close today", or wait for the close timer.',
        errNotJson: 'Response is not JSON: {0}',
        errTimeout: 'Request timed out ({0}): {1}',
      },
    }
    /**
     * 界面语言。
     *
     * 检测顺序（都失败就中文）：
     *   1. 宿主注入的 getPreference('uiLocale')（用户在插件设置里手动选）
     *   2. document.documentElement.lang（宿主的界面语言会写在这里）
     *   3. navigator.language（兜底）
     *
     * 为什么不用宿主的 locale 服务：客户端代码在 app.asar 里是打包过的，
     * 核实不到那个服务的真实形状。与其猜一个可能不存在的 API，
     * 不如用标准 DOM + 一个可手动覆盖的配置项。
     */
    // apply 里把 ctx 存下来：Panel 是工厂级组件，拿不到 apply 的参数，
    // 但要订阅宿主的 locale 服务。
    let runtimeCtx = null

    /**
     * 解析界面语言。优先级：
     *   ① 配置 uiLocale（手动指定）
     *   ② 宿主 locale 服务的 active —— 宿主界面真正的语言
     *   ③ document.lang → navigator.language（浏览器/OS 兜底）
     */
    function resolveLocale(pinned, hostActive) {
      const pin = String(pinned || '').trim()
      if (pin === 'zh' || pin === 'en') return pin
      const active = String(hostActive || '').trim()
      if (/^en/i.test(active)) return 'en'
      if (/^zh/i.test(active)) return 'zh'
      const docLang = typeof document !== 'undefined' && document.documentElement && document.documentElement.lang
      if (docLang) return /^en/i.test(String(docLang)) ? 'en' : 'zh'
      const nav = typeof navigator !== 'undefined' ? navigator.language : ''
      return /^en/i.test(String(nav || '')) ? 'en' : 'zh'
    }

    let currentLocale = resolveLocale('', '')

    /** 设置页改了语言时调用（由宿主配置推下来）。 */
    function setLocale(next) {
      if (next === 'zh' || next === 'en') {
        currentLocale = next
        return true
      }
      if (next === 'auto' || !next) {
        currentLocale = resolveLocale('', '')
        return true
      }
      return false
    }

    /**
     * 用宿主下发的文案表覆盖内联表（2026-12-04 评审：locale 外提后宿主是文案真源）。
     * 表里没有的键保持内联值；返回是否有变更。
     */
    function applyLocaleTable(table) {
      if (!table || typeof table !== 'object') return false
      let changed = false
      for (const lang of ['zh', 'en']) {
        const src = table[lang]
        if (!src || typeof src !== 'object') continue
        for (const [key, value] of Object.entries(src)) {
          if (typeof value === 'string' && I18N[lang][key] !== value) {
            I18N[lang][key] = value
            changed = true
          }
        }
      }
      return changed
    }

    const isZh = () => currentLocale === 'zh'
    /**
     * 取一条文案。
     *
     * 缺 key 时的回落链：当前语言 → 英文 → key 名。
     * 为什么中间要插英文：中文表漏一个键时，英文界面至少还是英文；
     * 直接回落 key 名会在界面上露出 `secPitfalls` 这种内部标识（比缺字更难看，
     * 而且英文界面里冒出中文同样不可接受）。
     */
    const T2 = (key) => {
      const table = currentLocale === 'zh' ? I18N.zh : I18N.en
      const hit = table[key]
      if (hit) return hit
      const fallback = I18N.en[key]
      return fallback || key
    }
    /**
     * 带占位符的文案：`tf('nodesEdges', 12, 30)` → `12 节点 / 30 边`。
     *
     * 占位符是 `{0}` `{1}`…（数字在串里，不在 key 名里 —— 键集校验只认纯字母 key）。
     * 用 split/join 而不是 new RegExp：文案里的 `$` `/` 之类不会被当成语法。
     */
    const tf = (key, ...vars) => {
      let out = T2(key)
      for (let i = 0; i < vars.length; i += 1) {
        out = out.split('{' + i + '}').join(String(vars[i]))
      }
      return out
    }
    const VERSION = '2.6.4'
    const KIND = 'chronicle'

    /**
     * 起居注图标：三片竹简（内联 SVG）。
     *
     * 几何与 icon.svg 完全一致 —— 那是同一张图的矢量版：
     *   底板   x4 y4 w56 h56 rx7.2  #2E3138
     *   竹片   x12.57/26.37/40.18  w11.26 h38.86  #B39B77
     *   米色列 x16.08/29.88/43.69  w4.23 h19.04   #F1E7D4
     *   小横条 y41.25 / y44.98                    #F1E7D4
     *
     * 为什么内联而不是 <img src="icon.svg">：
     * 面板跑在 web 端，插件的静态文件没有公开 URL；内联 SVG 还能跟着
     * 主题走 currentColor（这里只有底板与竹色是固定色，条纹用固定米色）。
     *
     * 宿主的两处用法：
     *   · 指南卡片 entry.icon —— 不给就显示默认的 CubeGlyph 立方体占位符
     *   · 标签 chip —— chip 里只有标题槽的内容，宿主自己不加图标
     */
    function ChronicleIcon({ size = 22, className }) {
      const bars = []
      const xs = [12.57, 26.37, 40.18]
      const cx = [16.08, 29.88, 43.69]
      for (let i = 0; i < 3; i += 1) {
        bars.push(h('rect', { key: 'bar' + i, x: xs[i], y: 12.57, width: 11.26, height: 38.86, rx: 0.6, fill: '#B39B77' }))
        bars.push(h('rect', { key: 'col' + i, x: cx[i], y: 16.42, width: 4.23, height: 19.04, fill: '#F1E7D4' }))
        bars.push(h('rect', { key: 'r1' + i, x: cx[i], y: 41.25, width: 4.23, height: 2.15, fill: '#F1E7D4' }))
        bars.push(h('rect', { key: 'r2' + i, x: cx[i], y: 44.98, width: 4.23, height: 2.15, fill: '#F1E7D4' }))
      }
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 64 64',
          className,
          'aria-hidden': 'true',
          focusable: 'false',
        },
        h('rect', { x: 4, y: 4, width: 56, height: 56, rx: 7.2, fill: '#2E3138' }),
        ...bars,
      )
    }
    const IMPL_ID = 'dsh-chronicle.panel'

    /** 全部走宿主主题 token；token 名取自 Theme.listTokens 的真实清单，带 fallback。 */
    const T = {
      fg: 'var(--dsw-alias-label-primary, #e8eaed)',
      dim: 'var(--dsw-alias-label-secondary, rgba(232,234,237,.62))',
      /**
       * 三级文字。
       *
       * 2026-12-04 评审 C5：原来 fallback 是 `rgba(232,234,237,.42)`，
       * 叠在深色底（#1e1e1e）上合成约 #737373，对比度 ~3.7:1，达不到 AA 的 4.5:1。
       * 这些字正是「时间戳 / 条数 / 图例」这类小字，恰恰最需要对比度。
       * 改成实色 #9aa0a6：对 #1a1a1a–#2b2b2b 这一段常见深色底的对比度都在 5.0:1 以上
       * （实色不随底色漂移，比再调一次 alpha 更可控），同时仍比 fg 暗、保持层级。
       * 宿主给了 --dsw-alias-label-tertiary 时以宿主为准（那套是宿主自己标定过的）。
       */
      faint: 'var(--dsw-alias-label-tertiary, #9aa0a6)',
      line: 'var(--dsw-alias-border-l1, rgba(127,127,127,.2))',
      surface: 'var(--dsw-alias-bg-layer-1, transparent)',
      chip: 'var(--dsw-alias-bg-layer-2, rgba(127,127,127,.14))',
      hover: 'var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.12))',
      accent: 'var(--dsw-alias-brand-primary, #4c78ff)',
      onAccent: 'var(--dsw-alias-label-primary-inverted, #fff)',
      warn: 'var(--dsw-alias-state-warn-primary, #e8a33d)',
    }

    async function call(path, params, options) {
      const timeoutMs = (options && options.timeoutMs) || 8000
      const qs = params ? '?' + new URLSearchParams(params).toString() : ''
      const controller = typeof AbortController === 'function' ? new AbortController() : null
      const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : 0
      try {
        const response = await fetch('/chronicle/api/' + path + qs, {
          headers: { accept: 'application/json' },
          // 没有超时的话，请求悬挂会让面板永久停在「读取中…」（面板补审 P0-1）
          signal: controller ? controller.signal : undefined,
        })
        const text = await response.text()
        if (!response.ok) throw new Error('HTTP ' + response.status + ' · ' + text.slice(0, 120))
        try {
          return JSON.parse(text)
        } catch {
          // 落到 SPA fallback 会拿回 HTML —— 这里把证据留着，便于下次一眼定位
          throw new Error(tf('errNotJson', text.slice(0, 80).replace(/\s+/g, ' ')))
        }
      } catch (error) {
        if (error && error.name === 'AbortError') throw new Error(tf('errTimeout', timeoutMs + 'ms', path))
        throw error
      } finally {
        if (timer) clearTimeout(timer)
      }
    }

    /**
     * 键盘可达的「可点击块」属性。
     *
     * 为什么不用真的 <button>：这些行里嵌了可换行正文、徽标与星标，
     * 原生 button 会把它们压成一行并套上浏览器默认样式，视觉要整套重做。
     * role="button" + tabIndex + Enter/Space 是 WAI-ARIA 允许的等价做法，
     * 但三件套少一样就等于「鼠标能用、键盘不能用」，所以集中在这里生成，
     * 免得某个行忘了补 keydown。
     */
    function clickable(onActivate, extra) {
      return {
        role: 'button',
        tabIndex: 0,
        onClick: onActivate,
        onKeyDown: (event) => {
          if (!event) return
          const key = event.key
          if (key === 'Enter' || key === ' ' || key === 'Spacebar') {
            if (typeof event.preventDefault === 'function') event.preventDefault()
            onActivate(event)
          }
        },
        ...(extra || {}),
      }
    }

    function Row({ entry }) {
      const [open, setOpen] = useState(false)
      const is = open ? 'true' : 'false'
      return h(
        'div',
        {
          ...clickable(() => setOpen(!open), { 'aria-expanded': is }),
          style: { padding: '8px 2px', borderBottom: '1px solid ' + T.line, cursor: 'pointer' },
        },
        h(
          'div',
          { style: { display: 'flex', gap: 6, alignItems: 'baseline', flexWrap: 'wrap' } },
          h(
            'span',
            {
              title: tf('importanceTitle', entry.importance || 1),
              style: { color: entry.importance >= 4 ? T.warn : T.accent, fontSize: 11, flex: '0 0 auto', letterSpacing: 1 },
            },
            '★'.repeat(Math.max(1, Math.min(5, Math.round(Number(entry.importance) || 1)))),
          ),
          entry.project && entry.project !== 'unknown'
            ? h(
                'span',
                {
                  style: {
                    fontSize: 10,
                    flex: '0 0 auto',
                    padding: '0 5px',
                    borderRadius: 999,
                    background: T.chip,
                    color: T.dim,
                  },
                },
                '#' + entry.project,
              )
            : null,
          h('span', { style: { color: T.fg, fontSize: 13, lineHeight: 1.45, flex: 1, minWidth: 0 } }, entry.title || T2('untitled')),
        ),
        entry.claim
          ? h(
              'div',
              {
                style: {
                  color: T.dim,
                  fontSize: 12,
                  marginTop: 2,
                  lineHeight: 1.5,
                  display: '-webkit-box',
                  WebkitLineClamp: open ? 99 : 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                },
              },
              entry.claim,
            )
          : null,
        h(
          'div',
          { style: { color: T.faint, fontSize: 11, marginTop: 3, fontFamily: 'ui-monospace, monospace' } },
          (entry.ws && entry.ws !== 'unknown' ? entry.ws + ' · ' : '') +
            (entry.day || String(entry.ts || '').slice(0, 10)) +
            ' · ' +
            (entry.ref || ''),
        ),
        open && entry.basis
          ? h('div', { style: { color: T.dim, fontSize: 12, marginTop: 4, lineHeight: 1.5 } }, T2('basisLabel') + entry.basis)
          : null,
      )
    }

    /** 事实类型 → 文案键。另存一张表：渲染里再建对象字面量会被每行重建一次。 */
    const FACT_KIND_KEYS = {
      decision: 'kindDecision',
      convention: 'kindConvention',
      pitfall: 'kindPitfall',
      rejected: 'kindRejected',
      question: 'kindQuestion',
    }

    /** 事实行：类型徽标 + 标题 + 项目 + 状态 + 命中数。 */
    function FactRow({ fact, onSelect, highlight }) {
      const kindKey = FACT_KIND_KEYS[fact.kind]
      const badge = kindKey ? T2(kindKey) : String(fact.kind || '')
      const stateText =
        fact.status === 'superseded' ? T2('stSuperseded') : fact.status === 'repeated' ? T2('stRepeated') : T2('stSingle')
      return h(
        'div',
        {
          ...(onSelect ? clickable(() => onSelect(fact.title), { title: T2('locateInGraph') }) : {}),
          style: {
            padding: '8px 2px',
            borderBottom: '1px solid ' + T.line,
            cursor: onSelect ? 'pointer' : 'default',
            background: highlight && fact.title === highlight ? T.chip : 'transparent',
            borderRadius: highlight && fact.title === highlight ? 4 : 0,
          },
        },
        h(
          'div',
          { style: { display: 'flex', gap: 6, alignItems: 'baseline', flexWrap: 'wrap' } },
          h(
            'span',
            { style: { fontSize: 10, padding: '0 5px', borderRadius: 999, background: T.chip, color: T.dim } },
            badge,
          ),
          h('span', { style: { color: T.fg, fontSize: 13, flex: 1, minWidth: 0 } }, fact.title || T2('untitled')),
        ),
        h(
          'div',
          { style: { color: T.faint, fontSize: 11, marginTop: 3 } },
          `${fact.project} · ${stateText} · ${tf('hitsLabel', fact.hits || 0)}`,
        ),
        fact.statement
          ? h(
              'div',
              {
                style: {
                  color: T.dim,
                  fontSize: 12,
                  marginTop: 3,
                  lineHeight: 1.5,
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                },
              },
              fact.statement,
            )
          : null,
      )
    }

    /** 线索行：跨了几天、哪天到哪天。 */
    function ArcRow({ arc, onSelect }) {
      return h(
        'div',
        {
          ...(onSelect ? clickable(() => onSelect(arc.title), { title: T2('locateInGraph') }) : {}),
          style: {
            padding: '8px 2px',
            borderBottom: '1px solid ' + T.line,
            cursor: onSelect ? 'pointer' : 'default',
          },
        },
        h('div', { style: { color: T.fg, fontSize: 13 } }, arc.title || T2('untitled')),
        h(
          'div',
          { style: { color: T.faint, fontSize: 11, marginTop: 3 } },
          `${arc.project} · ${tf('arcSpanDays', arc.days?.length || 0)} · ${arc.span}`,
        ),
      )
    }

    /**
     * 力导向布局（静态计算，不跑 requestAnimationFrame）。
     *
     * 为什么自己写：这个插件零第三方依赖，不能引 d3/vis。
     * 只需要"看起来像关系图"就够——节点数 ≤80 时 O(n²) 排斥 + 弹簧边
     * 迭代 200 次足够收敛，算一次不到 10ms。
     */
    function layoutGraph(nodes, edges, width, height) {
      const count = nodes.length || 1
      const points = nodes.map((node, index) => {
        const angle = (index / count) * Math.PI * 2
        return {
          ...node,
          x: width / 2 + Math.cos(angle) * width * 0.32,
          y: height / 2 + Math.sin(angle) * height * 0.32,
          vx: 0,
          vy: 0,
        }
      })
      const indexOf = new Map(points.map((point, index) => [String(point.name).toLowerCase(), index]))
      const links = edges
        .map((edge) => ({
          a: points[indexOf.get(String(edge.a).toLowerCase())],
          b: points[indexOf.get(String(edge.b).toLowerCase())],
          weight: edge.weight || 1,
        }))
        .filter((link) => link.a && link.b)

      for (let step = 0; step < 200; step += 1) {
        const repel = 1400 / Math.sqrt(step + 1)
        for (let i = 0; i < points.length; i += 1) {
          for (let j = i + 1; j < points.length; j += 1) {
            let dx = points[i].x - points[j].x
            let dy = points[i].y - points[j].y
            let d2 = dx * dx + dy * dy
            if (d2 < 0.01) {
              dx = (i - j) * 0.1 || 0.1
              dy = 0.1
              d2 = 0.02
            }
            const d = Math.sqrt(d2)
            const force = repel / d2
            const fx = (force * dx) / d
            const fy = (force * dy) / d
            points[i].vx += fx
            points[i].vy += fy
            points[j].vx -= fx
            points[j].vy -= fy
          }
        }
        for (const link of links) {
          const dx = link.b.x - link.a.x
          const dy = link.b.y - link.a.y
          const d = Math.sqrt(dx * dx + dy * dy) || 0.01
          const force = (d - 62) * 0.015
          const fx = (force * dx) / d
          const fy = (force * dy) / d
          link.a.vx += fx
          link.a.vy += fy
          link.b.vx -= fx
          link.b.vy -= fy
        }
        for (const point of points) {
          point.vx += (width / 2 - point.x) * 0.002
          point.vy += (height / 2 - point.y) * 0.002
          point.x = Math.max(12, Math.min(width - 12, point.x + point.vx * 0.6))
          point.y = Math.max(12, Math.min(height - 12, point.y + point.vy * 0.6))
          point.vx *= 0.62
          point.vy *= 0.62
        }
      }
      points.sort((a, b) => (a.degree || 0) - (b.degree || 0))
      return { points, links }
    }

    /** 事实节点的颜色：绿，和截图里那种分类色一致（深浅两套主题下都看得清）。 */
    const FACT_COLOR = '#4caf7d'

    /**
     * 力导向仿真：每帧 step() 一次，供 rAF 驱动，所以图是动的。
     * 节点数 ≤100 时 O(n²) 完全够用（40 节点约 800 对，每帧可忽略）。
     */
    function makeSim(nodes, edges, width, height) {
      const count = nodes.length || 1
      const points = nodes.map((node, index) => {
        const angle = (index / count) * Math.PI * 2
        return {
          ...node,
          x: width / 2 + Math.cos(angle) * width * 0.3,
          y: height / 2 + Math.sin(angle) * height * 0.3,
          vx: 0,
          vy: 0,
          fixed: false,
        }
      })
      const indexOf = new Map(points.map((point, index) => [String(point.name).toLowerCase(), index]))
      const links = edges
        .map((edge) => ({
          a: points[indexOf.get(String(edge.a).toLowerCase())],
          b: points[indexOf.get(String(edge.b).toLowerCase())],
          weight: edge.weight || 1,
        }))
        .filter((link) => link.a && link.b)

      let alpha = 1
      return {
        points,
        links,
        reheat() {
          alpha = 0.8
          if (typeof this.onReheat === 'function') this.onReheat()
        },
        step() {
          alpha *= 0.985
          const repel = 1400 * alpha + 120
          for (let i = 0; i < points.length; i += 1) {
            for (let j = i + 1; j < points.length; j += 1) {
              let dx = points[i].x - points[j].x
              let dy = points[i].y - points[j].y
              let d2 = dx * dx + dy * dy
              if (d2 < 0.01) {
                dx = (i - j) * 0.1 || 0.1
                dy = 0.1
                d2 = 0.02
              }
              const d = Math.sqrt(d2)
              const force = repel / d2
              const fx = (force * dx) / d
              const fy = (force * dy) / d
              points[i].vx += fx
              points[i].vy += fy
              points[j].vx -= fx
              points[j].vy -= fy
            }
          }
          for (const link of links) {
            const dx = link.b.x - link.a.x
            const dy = link.b.y - link.a.y
            const d = Math.sqrt(dx * dx + dy * dy) || 0.01
            const force = (d - 58) * 0.02
            const fx = (force * dx) / d
            const fy = (force * dy) / d
            link.a.vx += fx
            link.a.vy += fy
            link.b.vx -= fx
            link.b.vy -= fy
          }
          for (const point of points) {
            if (point.fixed) {
              point.vx = 0
              point.vy = 0
              continue
            }
            point.vx += (width / 2 - point.x) * 0.0025
            point.vy += (height / 2 - point.y) * 0.0025
            point.x = Math.max(10, Math.min(width - 10, point.x + point.vx * 0.6))
            point.y = Math.max(10, Math.min(height - 10, point.y + point.vy * 0.6))
            point.vx *= 0.6
            point.vy *= 0.6
          }
        },
      }
    }

    /**
     * 关系图谱：文件 / 项目 / 事实三类节点，支持缩放、拖动、节点拖拽。
     *
     * 三条实测反馈都在这里修：
     * ① 图是动的（rAF 逐步降温，看得见收敛过程）
     * ② 能缩放（滚轮）与平移（拖背景），双击复位
     * ③ 节点不再只是文件名——事实（决策/坑/约定）才是主角，绿色高亮
     */
    function GraphView({ data, focus, onClear, onNodeClick }) {
      const width = 420
      const height = 300
      const [view, setView] = React.useState({ k: 1, x: 0, y: 0 })
      const [frame, setFrame] = React.useState(0)
      const simRef = React.useRef(null)
      const dragRef = React.useRef(null)
      const clickRef = React.useRef(null)
      const panRef = React.useRef(null)

      React.useEffect(() => {
        const focusName = String(focus || '').trim().toLowerCase()
        const sim = makeSim(data?.nodes || [], data?.edges || [], width, height)
        simRef.current = sim
        setView({ k: 1, x: 0, y: 0 })
        let handle = 0
        let count = 0
        let running = true
        const tick = () => {
          if (!running) return
          sim.step()
          count += 1
          // 每 4 帧刷一次（原来 2 帧 ≈99 次全量 SVG 重建）
          if (count % 4 === 0) setFrame((value) => value + 1)
          // 关键修复（审计 P2-15）：原来 140 帧后**永久停掉**，
          // 于是 reheat() 无人消费 —— 拖拽只写 point.x/y，其它节点与连边完全不响应。
          // 现在上限变成"连续无活动 140 帧"，reheat 会重新点亮循环。
          // 原来 `count < 140 || alpha > 0.05` 的「或」让 140 帧永远不成立（alpha 收敛要 ~198 步）；
          // 改成「两个条件都要满足」，并在 alpha 收敛后立刻停（面板补审 P1-3）。
          if (count < 200 && sim.alpha > 0.05) handle = requestAnimationFrame(tick)
          else setFrame((value) => value + 1)
        }
        handle = requestAnimationFrame(tick)
        // reheat 时重新点亮 rAF 循环
        sim.onReheat = () => {
          count = 0
          if (!running) return
          cancelAnimationFrame(handle)
          handle = requestAnimationFrame(tick)
        }
        // 收敛后把焦点节点拖到画布中心（k=1.6）：从事实/线索点进来时直接看到它
        if (focusName) {
          const timer = setTimeout(() => {
            const target = sim.points.find((item) => String(item.name).toLowerCase() === focusName)
            if (target) {
              const k = 1.6
              setView({ k, x: width / 2 - target.x * k, y: height / 2 - target.y * k })
            }
          }, 900)
          return () => {
            running = false
            cancelAnimationFrame(handle)
            clearTimeout(timer)
          }
        }
        return () => {
          running = false
          cancelAnimationFrame(handle)
        }
      }, [data, focus])

      const sim = simRef.current
      if (!sim) {
        // 首帧：仿真还没建好，不是「没有数据」——别显示误导性的空态（审计 P2-17）
        return h('div', { style: { color: T.faint, fontSize: 12, padding: 12 } }, T2('loadingGraph'))
      }
      if (sim.points.length === 0) {
        return h('div', { style: { color: T.faint, fontSize: 12, padding: 12 } }, T2('emptyGraph'))
      }

      const toLocal = (event) => {
        const rect = event.currentTarget.getBoundingClientRect()
        return {
          x: ((event.clientX - rect.left) / rect.width) * width,
          y: ((event.clientY - rect.top) / rect.height) * height,
        }
      }

      const maxDegree = Math.max(1, ...sim.points.map((point) => point.degree || 0))
      const focusKey = String(focus || '').trim().toLowerCase()
      const radiusOf = (point) => {
        const base = point.kind === 'fact' ? 3.4 : 2 + 3.4 * ((point.degree || 0) / maxDegree)
        const boosted = focusKey && String(point.name).toLowerCase() === focusKey ? base * 1.6 : base
        return boosted * Math.sqrt(view.k)
      }

      return h(
        'div',
        null,
        focusKey
          ? h(
              'div',
              {
                style: {
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 10,
                  color: T.dim,
                  marginTop: 4,
                },
              },
              h('span', null, T2('focus') + focus),
              // 真的是 <button> 而不是 span + onClick：这块只有两个词，
              // 套默认按钮样式不会破坏布局，键盘与读屏器都能直接用。
              h(
                'button',
                {
                  type: 'button',
                  onClick: onClear,
                  title: T2('clearFocus'),
                  style: {
                    cursor: 'pointer',
                    color: T.faint,
                    background: 'transparent',
                    fontFamily: 'inherit',
                    fontSize: 10,
                    border: '1px solid ' + T.line,
                    borderRadius: 999,
                    padding: '0 5px',
                  },
                },
                T2('clear'),
              ),
            )
          : null,
        h(
          'svg',
          {
            viewBox: `0 0 ${width} ${height}`,
            width: '100%',
            // 键盘可达（2026-12-04 评审 C5）：原来只有滚轮/拖拽，
            // 没有指针设备的人看到图就卡死了。focusable + tabIndex 让它能进 tab 序列，
            // Esc 复位、+/- 缩放、方向键平移都在 onKeyDown 里。
            tabIndex: 0,
            role: 'application',
            'aria-label': T2('graphAria'),
            // 高度交给 CSS：`height="auto"` 是无效的 SVG 属性，
            // 浏览器每次渲染都会报 "Expected length, auto"（实测刷屏 8 条）
            style: {
              display: 'block',
              height: 'auto',
              background: T.chip,
              borderRadius: 8,
              marginTop: 4,
              touchAction: 'none',
              cursor: 'grab',
            },
            onWheel: (event) => {
              const factor = event.deltaY > 0 ? 0.9 : 1.1
              setView((value) => ({ ...value, k: Math.max(0.4, Math.min(3, value.k * factor)) }))
            },
            onPointerDown: (event) => {
              panRef.current = { x: event.clientX, y: event.clientY, vx: view.x, vy: view.y }
              event.currentTarget.setPointerCapture?.(event.pointerId)
            },
            onPointerMove: (event) => {
              if (dragRef.current) {
                const local = toLocal(event)
                const point = dragRef.current.point
                point.x = Math.max(6, Math.min(width - 6, local.x))
                point.y = Math.max(6, Math.min(height - 6, local.y))
                sim.reheat()
                setFrame((value) => value + 1)
                return
              }
              const pan = panRef.current
              if (!pan) return
              // 必须在调用 setView 之前把 ref 的值取出来。
              // setState 的 updater 是延迟执行的：等它跑时 onPointerUp 可能已经把
              // panRef.current 置成 null，读 ref 就会炸（2026-11-10 实测：
              // “Cannot read properties of null (reading 'vx')”）。
              const dx = event.clientX - pan.x
              const dy = event.clientY - pan.y
              const nextX = pan.vx + dx
              const nextY = pan.vy + dy
              setView((value) => ({ ...value, x: nextX, y: nextY }))
            },
            onPointerUp: () => {
              if (dragRef.current) {
                dragRef.current.point.fixed = false
                dragRef.current = null
                sim.reheat()
              }
              panRef.current = null
            },
            onDoubleClick: () => setView({ k: 1, x: 0, y: 0 }),
            /**
             * 键盘等价操作（评审 C5）。
             *
             * 复位必须给：缩放/平移之后没有任何非指针手段回到初始视角，
             * 键盘用户一旦把图推出画布就再也找不回来（没有「撤销」）。
             */
            onKeyDown: (event) => {
              if (!event) return
              const key = event.key
              const zoomBy = (factor) =>
                setView((value) => ({ ...value, k: Math.max(0.4, Math.min(3, value.k * factor)) }))
              if (key === 'Escape' || key === 'Esc') {
                if (typeof event.preventDefault === 'function') event.preventDefault()
                setView({ k: 1, x: 0, y: 0 })
                return
              }
              if (key === '+' || key === '=') {
                if (typeof event.preventDefault === 'function') event.preventDefault()
                zoomBy(1.2)
                return
              }
              if (key === '-' || key === '_') {
                if (typeof event.preventDefault === 'function') event.preventDefault()
                zoomBy(1 / 1.2)
                return
              }
              const step = 20
              const pan = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[key]
              if (!pan) return
              if (typeof event.preventDefault === 'function') event.preventDefault()
              setView((value) => ({ ...value, x: value.x + pan[0], y: value.y + pan[1] }))
            },
          },
          h(
            'g',
            { transform: `translate(${view.x} ${view.y}) scale(${view.k}) translate(${width / 2 - width / 2} 0)` },
            sim.links.map((link, index) =>
              h('line', {
                key: 'e' + index,
                x1: link.a.x,
                y1: link.a.y,
                x2: link.b.x,
                y2: link.b.y,
                stroke: T.line,
                strokeWidth: 0.4 + Math.min(1.2, (link.weight || 1) * 0.2),
                opacity: 0.5,
              }),
            ),
            sim.points
              .filter((point) => focusKey && String(point.name).toLowerCase() === focusKey)
              .map((point) =>
                h('circle', {
                  key: 'ring-' + point.name,
                  cx: point.x,
                  cy: point.y,
                  r: radiusOf(point) + 3,
                  fill: 'none',
                  stroke: FACT_COLOR,
                  strokeWidth: 1.2,
                  opacity: 0.9,
                }),
              ),
            sim.points.map((point) =>
              h(
                'circle',
                {
                  key: 'n' + point.name,
                  cx: point.x,
                  cy: point.y,
                  r: radiusOf(point),
                  fill: point.kind === 'fact' ? FACT_COLOR : point.kind === 'llm' ? T.warn : T.accent,
                  stroke: point.kind === 'fact' ? T.chip : 'none',
                  strokeWidth: 1,
                  style: { cursor: 'pointer' },
                  onPointerDown: (event) => {
                    event.stopPropagation()
                    // 自己捕获指针：否则指针移出 circle 后 onPointerMove/onPointerUp 都不再触发，
                    // dragRef 残留、point.fixed 永远 true ⇒ 节点被永久钉死（审计 P2-16）
                    try {
                      event.target.setPointerCapture?.(event.pointerId)
                    } catch {
                      /* 某些环境不支持捕获，忽略 */
                    }
                    dragRef.current = { point }
                    clickRef.current = { name: point.name, kind: point.kind, x: event.clientX, y: event.clientY, moved: false }
                    point.fixed = true
                  },
                  onPointerMove: (event) => {
                    const click = clickRef.current
                    if (!click) return
                    if (Math.abs(event.clientX - click.x) + Math.abs(event.clientY - click.y) > 4) click.moved = true
                  },
                  onPointerUp: () => {
                    // 拖动过就不算点击：否则每次拖节点都会误跳视图
                    const click = clickRef.current
                    clickRef.current = null
                    if (click && !click.moved && typeof onNodeClick === 'function') {
                      onNodeClick(click.name, click.kind)
                    }
                  },
                },
                h('title', null, `${point.name}${point.factKind ? ' · ' + point.factKind : ''} · ${tf('degrees', point.degree || 0)}`),
              ),
            ),
            sim.points
              .filter(
                (point) =>
                  point.kind === 'fact' ||
                  (point.degree || 0) >= maxDegree * 0.45 ||
                  view.k >= 1.8,
              )
              .map((point) =>
                h(
                  'text',
                  {
                    key: 't' + point.name,
                    x: point.x,
                    y: point.y - radiusOf(point) - 2,
                    fontSize: point.kind === 'fact' ? 6.6 : 6.2,
                    fill: point.kind === 'fact' ? T.fg : T.dim,
                    textAnchor: 'middle',
                  },
                  point.name.length > 16 ? point.name.slice(0, 15) + '…' : point.name,
                ),
              ),
          ),
        ),
        h(
          'div',
          { style: { color: T.faint, fontSize: 10.5, padding: '6px 0', lineHeight: 1.6 } },
          tf('nodesEdges', sim.points.length, sim.links.length) +
            // 2026-12-04 评审 C-graph：limit=80 是静默截断，被截掉的实体在图里不存在，
            // 用户从事实页点进来会「什么都不发生」。这里把总量与已显示量说出来。
            (Number(data?.total) > (data?.nodes || []).length
              ? tf('graphTruncated', data.total, (data?.nodes || []).length)
              : '') +
            ' · ',
          h('span', { style: { color: FACT_COLOR } }, T2('legendFact')),
          ' · ',
          h('span', { style: { color: T.warn } }, T2('legendProject')),
          ' · ',
          h('span', { style: { color: T.accent } }, T2('legendFile')),
          ' · ',
          T2('hint'),
        ),
      )
    }

    /* ---------- 图表（HTML/CSS，不用 SVG） ----------
       教训（2026-11-10 实测）：窄栏里用固定 viewBox 的 SVG，文字会被横向压扁甚至裁掉，
       列一多数字就重叠。条形/柱状这类东西交给 flex 与百分比，浏览器自己分配宽度更稳。
       只有关系图那种需要坐标变换的才用 SVG。 */

    const CHART = {
      head: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: 10, marginBottom: 4 },
      row: { display: 'flex', alignItems: 'center', gap: 6, height: 16, fontSize: 10 },
      label: { flex: '0 0 30px', color: 'inherit', whiteSpace: 'nowrap', overflow: 'hidden' },
      track: { flex: 1, position: 'relative', height: 7, borderRadius: 2, background: 'currentColor', opacity: 1 },
      fill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 2 },
      count: { flex: '0 0 34px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', opacity: 0.85 },
    }

    /** C1 · 事实构成 + 缺口：一行一类，条内左段=可用、右段=缺口。 */
    function FactsBars({ data }) {
      if (!data || !data.rows || data.rows.length === 0) return null
      const colorOf = (kind) =>
        kind === 'pitfall' ? T.warn : kind === 'decision' ? T.accent : kind === 'convention' ? FACT_COLOR : T.dim
      // 行标签按 kind 自己翻译：后端给的 label 是中文常量（lib/viz.js 的 LABELS），
      // 英文界面直接显示它就是半中半英。kind 认不出来时才退回后端给的 label。
      const labelOf = (row) => {
        const key = FACT_KIND_KEYS[row.kind]
        return (key && T2(key)) || row.label || T2('untitled')
      }
      /**
       * 结论句。
       *
       * 后端给的 data.headline 是一整句中文（lib/viz.js 里写死的），英文界面直接
       * 显示它就是半中半英 —— 而它偏偏是这张图的「读数」。中文沿用后端原文
       * （零漂移，后台改措辞客户端立刻跟上），英文用同一批数字自己拼一句。
       */
      const questionGap = (data.rows.find((row) => row.kind === 'question') || {}).gap || 0
      const percent = Math.round((data.debt / Math.max(1, data.total)) * 100)
      const headline =
        isZh() && data.headline
          ? data.headline
          : data.debt === 0
            ? tf('vizNoDebt', data.total)
            : tf('vizDebt', data.debt, percent) + (questionGap > 0 ? tf('vizDebtQuestion', questionGap) : '')
      return h(
        'div',
        { style: { marginTop: 12 } },
        h(
          'div',
          { style: { ...CHART.head, color: T.dim } },
          h('span', null, tf('chartFactsHead', data.total)),
          h('span', { style: { color: data.debt > 0 ? T.warn : T.faint } }, data.debt > 0 ? tf('gapLabel', data.debt) : T2('noGap')),
        ),
        data.rows.map((row) =>
          h(
            'div',
            { key: row.kind, style: { ...CHART.row, color: T.fg } },
            h('span', { style: CHART.label }, labelOf(row)),
            h(
              'span',
              { style: { ...CHART.track, background: T.line } },
              h('span', {
                style: {
                  ...CHART.fill,
                  width: `${Math.max(2, (row.filled / Math.max(1, row.total)) * 100)}%`,
                  background: colorOf(row.kind),
                },
              }),
            ),
            h('span', { style: CHART.count }, `${row.filled}/${row.total}`),
          ),
        ),
        h('div', { style: { fontSize: 9.5, marginTop: 4, color: data.debt > 0 ? T.dim : T.faint, lineHeight: 1.5 } }, headline),
      )
    }

    /** C2 · 近 N 天堆叠柱：0 条的那天画 1px 基线块，区分「没干活」与「没数据」。 */
    function DailyBars({ data, dropped }) {
      if (!data || !data.days || data.days.length === 0) return null
      const colorOf = (key) =>
        key === 'pitfalls' ? T.warn : key === 'decisions' ? T.accent : key === 'projects' ? FACT_COLOR : T.dim
      return h(
        'div',
        { style: { marginTop: 12 } },
        h(
          'div',
          { style: { ...CHART.head, color: T.dim } },
          h('span', null, tf('dailyBarsHead', data.span, data.total)),
          dropped > 0 ? h('span', { style: { color: T.warn } }, tf('droppedLabel', dropped)) : h('span', null, ''),
        ),
        h(
          'div',
          { style: { display: 'flex', alignItems: 'flex-end', gap: 2, height: 54 } },
          data.days.map((day) => {
            const segments = [
              ['projects', day.projects],
              ['decisions', day.decisions],
              ['pitfalls', day.pitfalls],
              ['others', day.others],
            ].filter(([, value]) => value > 0)
            return h(
              'div',
              {
                key: day.day,
                title: tf('dayBarTitle', day.day, day.total),
                style: { flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', minWidth: 0 },
              },
              day.total === 0
                ? h('div', { style: { height: 1, background: T.line } })
                : segments.map(([key, value]) =>
                    h('div', {
                      key,
                      style: {
                        height: `${Math.max(6, (value / data.max) * 46)}px`,
                        background: colorOf(key),
                        borderRadius: 1,
                        marginTop: 1,
                      },
                    }),
                  ),
            )
          }),
        ),
        h(
          'div',
          { style: { display: 'flex', justifyContent: 'space-between', fontSize: 9, color: T.faint, marginTop: 3 } },
          h('span', null, data.days[0].day.slice(5)),
          h('span', null, data.days[data.days.length - 1].day.slice(5)),
        ),
      )
    }

    /** C3 · 跨天线索：和堆叠柱共用日轴；无线索时整体不渲染。 */
    function ArcSpans({ data, axis }) {
      if (!data || !data.rows || data.rows.length === 0) return null
      const days = (axis && axis.days) || []
      const indexOf = new Map(days.map((item, index) => [item.day, index]))
      const span = Math.max(1, days.length)
      return h(
        'div',
        { style: { marginTop: 12 } },
        h(
          'div',
          { style: { ...CHART.head, color: T.dim } },
          h('span', null, tf('arcChartHead', data.rows.length, data.rest ? '+' + data.rest : '')),
          h('span', null, ''),
        ),
        data.rows.map((arc) => {
          const first = indexOf.has(arc.days[0]) ? indexOf.get(arc.days[0]) : 0
          const last = indexOf.has(arc.days[arc.days.length - 1]) ? indexOf.get(arc.days[arc.days.length - 1]) : span - 1
          return h(
            'div',
            { key: arc.id || arc.title, style: { ...CHART.row, height: 18, color: T.fg } },
            h(
              'span',
              { style: { ...CHART.label, flex: '0 0 96px', color: T.dim } },
              arc.title.length > 12 ? arc.title.slice(0, 11) + '…' : arc.title,
            ),
            h(
              'span',
              { style: { ...CHART.track, height: 5, background: T.line } },
              h('span', {
                style: {
                  ...CHART.fill,
                  left: `${(first / span) * 100}%`,
                  width: `${Math.max(4, ((last - first + 1) / span) * 100)}%`,
                  background: FACT_COLOR,
                },
              }),
            ),
          )
        }),
        data.rest > 0 ? h('div', { style: { fontSize: 9, color: T.faint } }, tf('arcRestLabel', data.rest)) : null,
      )
    }

    /**
     * 「近期」= 按天的**时间轴**。
     *
     * 改版原因（2026-11-10 用户实测）：「近期里没有时间轴」。
     * 旧版把 7 天的条目按板块混在一起平铺，跨天不分区，
     * 于是「哪件事是哪天做的」完全看不出来 —— 又回到了「条目孤立无意义」。
     *
     * 现在每天一块：
     *   日期 + 星期 + 条数
     *   当天日结（LLM 写的；没有就提示怎么产出）
     *   当天条目，按 项目/决策/坑/其余 分组
     */
    const SECTION_ORDER = ['projects', 'decisions', 'conventions', 'pitfalls', 'rejected', 'questions', 'threads']
    /** 板块 → 文案键。分节标题原来写死中文，宿主切英文时会露出「坑与根因」。 */
    const SECTION_KEYS = {
      projects: 'secProjects',
      decisions: 'secDecisions',
      conventions: 'secConventions',
      pitfalls: 'secPitfalls',
      rejected: 'secRejected',
      questions: 'secQuestions',
      threads: 'secThreads',
    }

    /** 星期名走同一张文案表：中文 周日…周六 / 英文 Sun…Sat。 */
    const WEEKDAY_KEYS = ['wdSun', 'wdMon', 'wdTue', 'wdWed', 'wdThu', 'wdFri', 'wdSat']

    /** 某天的星期（用本地时区，别用 UTC 否则跨时区会差一天）。 */
    function weekdayOf(day) {
      const date = new Date(day + 'T12:00:00')
      if (Number.isNaN(date.getTime())) return ''
      return T2(WEEKDAY_KEYS[date.getDay()])
    }

    /** 渲染一天之内的条目：按板块分组，组内保持已排好的顺序。 */
    function renderDayEntries(entries) {
      const groups = new Map()
      for (const entry of entries) {
        const key = SECTION_ORDER.includes(entry.section) ? entry.section : 'threads'
        if (!groups.has(key)) groups.set(key, [])
        groups.get(key).push(entry)
      }
      const nodes = []
      for (const key of SECTION_ORDER) {
        const list = groups.get(key)
        if (!list || list.length === 0) continue
        nodes.push(
          h(
            'div',
            {
              key: 'sec-' + key,
              style: { fontSize: 10, color: T.faint, margin: '6px 0 2px', letterSpacing: '.04em' },
            },
            `${T2(SECTION_KEYS[key])} · ${list.length}`,
          ),
        )
        for (const entry of list) nodes.push(h(Row, { key: entry.ref, entry }))
      }
      return nodes
    }

    /** 一天的卡片：日期头 + 日结 + 当天条目。 */
    function renderDay(bucket) {
      const nodes = []
      nodes.push(
        h(
          'div',
          {
            key: 'day-' + bucket.day,
            style: {
              display: 'flex',
              alignItems: 'baseline',
              gap: 6,
              margin: '14px 0 4px',
              paddingBottom: 3,
              borderBottom: '1px solid ' + T.line,
            },
          },
          h('span', { style: { fontSize: 12, fontWeight: 600, color: T.fg } }, bucket.day),
          h('span', { style: { fontSize: 10, color: T.faint } }, weekdayOf(bucket.day)),
          h(
            'span',
            { style: { fontSize: 10, color: T.faint, marginLeft: 'auto' } },
            Number(bucket.shown) > 0 && Number(bucket.shown) < Number(bucket.count)
              ? tf('dayCountShown', bucket.shown, bucket.count)
              : tf('dayCount', bucket.count),
          ),
        ),
      )
      if (bucket.summary) {
        nodes.push(
          h(
            'div',
            {
              key: 'sum-' + bucket.day,
              style: {
                margin: '6px 0 4px',
                padding: '7px 10px',
                borderLeft: '2px solid ' + T.accent,
                background: T.chip,
                borderRadius: 4,
                color: T.fg,
                fontSize: 12,
                lineHeight: 1.65,
                whiteSpace: 'pre-wrap',
              },
            },
            bucket.summary,
          ),
        )
      } else {
        nodes.push(
          h(
            'div',
            {
              key: 'nosum-' + bucket.day,
              style: { fontSize: 10, color: T.faint, margin: '4px 0 2px', fontStyle: 'italic' },
            },
            T2('noDaySummary'),
          ),
        )
      }
      nodes.push(...renderDayEntries(bucket.entries))
      return nodes
    }

    /**
     * 一页渲染多少条（只用于「近期」）。
     *
     * 为什么要有：recent 一次拉 200 条（面板补审 P1-4 为了不丢整天），
     * 但 200 条一次性铺进 DOM 会把面板卡住 —— 每条都带 claim 折叠、星标、
     * monospace 时间戳，一次重渲染要几十毫秒，切视图时肉眼可见地顿。
     * 30 条一页 + 「加载更多」是纯本地切片：数据早就拿到了，点一下只是多渲染，
     * 不再发请求（零往返），也不会让首屏变慢。
     */
    const RECENT_PAGE_SIZE = 30

    /**
     * 把 dayList 归一成「按天分块」的数组。
     * 后端没给 dayList 时（老版本 / 空数据）退化成按 entry.day 自己分。
     */
    function toBuckets(dayList, entries) {
      if (Array.isArray(dayList) && dayList.length > 0) return dayList
      const map = new Map()
      for (const entry of entries || []) {
        const key = String(entry.day || '')
        if (!map.has(key)) map.set(key, { day: key, summary: '', count: 0, entries: [] })
        const bucket = map.get(key)
        if (!bucket.summary && entry.daySummary) bucket.summary = entry.daySummary
        bucket.count += 1
        bucket.entries.push(entry)
      }
      return [...map.values()].sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0))
    }

    /** 这些块一共多少条（分页前的总量）。 */
    function countBuckets(buckets) {
      let total = 0
      for (const bucket of buckets) total += (Array.isArray(bucket.entries) ? bucket.entries.length : 0) || 0
      return total
    }

    /**
     * 按条目数切片：整天进，不把某一天的条目劈成两半
     * （半个「坑与根因」分组比少一条更让人困惑）。
     * 只有某一天自身就超过 limit 时才在块内截断，否则那一天永远显示不出来。
     */
    function sliceBuckets(buckets, limit) {
      const out = []
      let used = 0
      for (const bucket of buckets) {
        if (used >= limit) break
        const list = Array.isArray(bucket.entries) ? bucket.entries : []
        const room = limit - used
        if (list.length <= room) {
          out.push(bucket)
          used += list.length
          continue
        }
        // 保留真实总数，另记「本页显示了几条」（2026-12-04 实机：日卡显示 30 条，摘要同一段写 86 条）
        out.push({ ...bucket, entries: list.slice(0, room), count: Number(bucket.count) || list.length, shown: room })
        used += room
        break
      }
      return out
    }

    /** 时间轴主体：新的一天在上。给了 limit 就只渲染前 limit 条（本地切片，零请求）。 */
    function renderTimeline(dayList, entries, limit) {
      const buckets = toBuckets(dayList, entries)
      if (buckets.length === 0) return null
      const shown = typeof limit === 'number' && limit > 0 ? sliceBuckets(buckets, limit) : buckets
      const nodes = []
      for (const bucket of shown) nodes.push(...renderDay(bucket))
      return nodes
    }

    /** 未输入关键词时，别把「还没搜」说成「搜不到」（面板补审 P2）。 */
    function nextQueryHint(viewName, queryText) {
      const typed = String(queryText || '').trim()
      if ((viewName === 'search' || viewName === 'related') && !typed) {
        return viewName === 'search' ? T2('hintSearch') : T2('hintRelated')
      }
      return T2('emptySearch')
    }

    /** 检索结果行：保留检索顺序，并把相关性分数显示出来（面板补审 P0-2）。 */
    function SearchRow({ entry }) {
      const title = String((entry && entry.title) || T2('untitled'))
      const claim = String((entry && (entry.claim || entry.statement)) || '')
      const day = String((entry && entry.day) || '')
      const score = entry && typeof entry.score === 'number' ? entry.score : null
      return h(
        'div',
        { style: { padding: '8px 12px', borderBottom: '1px solid ' + T.line } },
        h(
          'div',
          { style: { display: 'flex', gap: 8, alignItems: 'baseline' } },
          score !== null
            ? h('span', { style: { color: T.accent, fontSize: 11, fontVariantNumeric: 'tabular-nums' } }, score.toFixed(2))
            : null,
          h('span', { style: { color: T.fg, fontSize: 12, fontWeight: 600, flex: 1 } }, title),
          day ? h('span', { style: { color: T.faint, fontSize: 11 } }, day) : null,
        ),
        claim
          ? h(
              'div',
              { style: { color: T.dim, fontSize: 11, lineHeight: 1.55, marginTop: 2 } },
              claim.length > 160 ? claim.slice(0, 160) + '…' : claim,
            )
          : null,
      )
    }

    /**
     * 近 7 天摘要：一段可直接复制的文字。
     * C2 冻结纪传体后，用这块补面板首屏（0 新 API，只用 recent 已返回的 dayList）。
     */
    function weekDigestText(dayList, digest) {
      // 2026-12-04 实机：摘要原来只用 recent 的 dayList（limit=200），忙的一周只覆盖 3 天。
      // summary 现在带全量按天聚合的 digest；有它就用它，没有（老宿主/测试桩）退回 dayList。
      const full = Array.isArray(digest) ? digest : []
      const list =
        full.length > 0
          ? full.map((day) => ({
              day: day.day,
              count: Number(day.count) || 0,
              summary: day.summary || '',
              entries: Array.isArray(day.tops) ? day.tops : [],
              topsOnly: true,
            }))
          : Array.isArray(dayList)
            ? dayList
            : []
      if (list.length === 0) return ''
      const countOf = (day) =>
        Number(day.count) || (Array.isArray(day.entries) ? day.entries.length : 0) || 0
      const total = list.reduce((sum, day) => sum + countOf(day), 0)
      const lines = [tf('digestHeader', list.length, total)]
      for (const day of list) {
        lines.push('', String(day.day || '') + tf('digestDay', countOf(day)))
        const summary = String(day.summary || '').trim()
        if (summary) lines.push(summary.length > 120 ? summary.slice(0, 120) + '…' : summary)
        const tops = day.topsOnly
          ? day.entries
          : (Array.isArray(day.entries) ? day.entries : [])
              .slice()
              .sort((a, b) => (Number(b.importance) || 1) - (Number(a.importance) || 1))
              .slice(0, 3)
        for (const entry of tops) lines.push('- ★' + (entry.importance || 1) + ' ' + (entry.title || ''))
      }
      return lines.join('\n')
    }

    function WeekDigest({ dayList, digest }) {
      const [copied, setCopied] = useState('')
      const text = weekDigestText(dayList, digest)
      if (!text) return null
      const copy = () => {
        try {
          const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : null
          if (clipboard && typeof clipboard.writeText === 'function') {
            clipboard.writeText(text).then(
              () => setCopied('ok'),
              () => setCopied('fail'),
            )
          } else setCopied('fail')
        } catch {
          setCopied('fail')
        }
      }
      return h(
        'div',
        {
          style: {
            margin: '10px 12px 4px',
            padding: 10,
            border: '1px solid ' + T.line,
            borderRadius: 8,
          },
        },
        h(
          'div',
          { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 } },
          h('strong', { style: { color: T.fg, fontSize: 12 } }, T2('digestTitle')),
          h(
            'button',
            {
              type: 'button',
              onClick: copy,
              style: {
                padding: '2px 10px',
                borderRadius: 6,
                border: '1px solid ' + T.line,
                background: 'transparent',
                color: T.dim,
                fontSize: 11,
                cursor: 'pointer',
              },
            },
            copied === 'ok' ? T2('copied') : copied === 'fail' ? T2('copyFailed') : T2('copy'),
          ),
        ),
        h(
          'pre',
          {
            style: {
              margin: 0,
              whiteSpace: 'pre-wrap',
              fontSize: 11,
              lineHeight: 1.55,
              color: T.dim,
              maxHeight: 220,
              overflow: 'auto',
            },
          },
          text,
        ),
      )
    }

    function Panel() {
      const [view, setView] = useState('recent')
      const [query, setQuery] = useState('')
      const [state, setState] = useState({ loading: true, error: '', entries: [], summary: null, dayList: [] })
      // 宿主界面语言：订阅 locale 服务（active 就是它当前的语言）。
      // 用 state 存 —— 模块级变量改了不会触发 React 重渲染。
      const [hostLocale, setHostLocale] = useState('')
      useEffect(() => {
        const service =
          runtimeCtx && typeof runtimeCtx.get === 'function' ? runtimeCtx.get('locale') : null
        if (!service || typeof service.getSnapshot !== 'function') return
        const sync = () => {
          const snapshot = service.getSnapshot()
          setHostLocale(snapshot && snapshot.active ? String(snapshot.active) : '')
        }
        sync()
        if (typeof service.subscribe !== 'function') return
        const off = service.subscribe(sync)
        // 宿主返回的卸载句柄形状未经核实（client inspect 10s 超时），三种都兜住：
        if (typeof off === 'function') return off
        if (off && typeof off.dispose === 'function') return () => off.dispose()
        return undefined
      }, [])
      // 语言同步给 T2（模块级）。仍然在渲染期写，但用 useMemo 收敛为「locale 变了才写」，
      // 减少并发渲染/丢弃渲染带来的撕裂（完全纯净需要把 locale 当参数逐层传，留作后续）。
      const resolvedLocale = resolveLocale(state.summary && state.summary.uiLocale, hostLocale)
      useMemo(() => {
        currentLocale = resolvedLocale
      }, [resolvedLocale])
      // 从「事实 / 线索」点进图谱时记住要聚焦哪个节点
      const [focus, setFocus] = useState('')
      // 从图谱点进「事实」时高亮那一条
      const [highlight, setHighlight] = useState('')
      // 重试计数：错误态点「重试」或重复点当前标签时 +1，触发重新 load（面板补审 P0-1）
      const [retryTick, setRetryTick] = useState(0)
      // 「近期」当前渲染到第几页（每页 RECENT_PAGE_SIZE 条，本地切片，不发请求）
      const [page, setPage] = useState(1)
      const seq = useRef(0)
      // 文案表从宿主覆盖后需要一次重渲染（表在模块级，改它不会自动触发渲染）
      const [, setLocaleRev] = useState(0)
      // 渲染期同步语言：state.summary.uiLocale 由宿主下发。
      // 不能只在 load() 里 setLocale —— 重渲染时（比如切视图）就拿不到了。
      if (state.summary && (state.summary.uiLocale === 'zh' || state.summary.uiLocale === 'en')) {
        currentLocale = state.summary.uiLocale
      }

      // 文案外提：只在宿主 summary 宣告 localeEndpoint 时取一次；读不到就继续用内联表
      const localeEndpoint = Boolean(state.summary && state.summary.localeEndpoint)
      useEffect(() => {
        if (!localeEndpoint) return undefined
        let alive = true
        call('locale')
          .then((table) => {
            if (!alive) return
            if (applyLocaleTable(table)) setLocaleRev((n) => n + 1)
          })
          .catch(() => {})
        return () => { alive = false }
      }, [localeEndpoint])

      // 图谱 → 视图：绿点（事实）去事实库定位，褐点/黄点（文件/项目）去检索
      const nodeClick = useCallback((name, kind) => {
        const label = String(name || '').trim()
        if (!label) return
        if (kind === 'fact') {
          setHighlight(label)
          setView('facts')
          return
        }
        setHighlight('')
        setQuery(label)
        setView('search')
      }, [])

      const focusOn = useCallback((name) => {
        setFocus(String(name || ''))
        setView('graph')
      }, [])

      const load = useCallback(async (nextView, nextQuery) => {
        const mine = ++seq.current
        setState((prev) => ({ ...prev, loading: true, error: '' }))
        try {
          const summary = await call('summary')
          let entries = []
          let dayList = []
          if (nextView === 'recent') {
            // 50 条在忙碌的一周只覆盖最近 1–2 天，其余天会从时间轴里整块消失（面板补审 P1-4）
            const data = await call('recent', { days: '7', limit: '200' })
            entries = data.entries || []
            // 时间轴：按天分块，每块带当天日结（原来是平铺，跨天混成一锅）
            dayList = data.dayList || []
          } else if (nextView === 'facts') {
            const data = await call('facts', { limit: '100' })
            entries = data.facts || []
          } else if (nextView === 'arcs') {
            const data = await call('arcs')
            entries = data.arcs || []
          } else if (nextView === 'graph') {
            const [data, viz] = await Promise.all([call('graph', { limit: '80' }), call('viz', { days: '14' })])
            data.viz = viz
            entries = data.nodes && data.nodes.length > 0 ? [data] : []
          } else if (nextQuery.trim()) {
            const key = nextView === 'search' ? 'search' : 'related'
            const param = nextView === 'search' ? { q: nextQuery.trim() } : { name: nextQuery.trim() }
            const data = await call(key, param)
            entries = data.results || data.entries || []
          }
          if (mine !== seq.current) return
          // 宿主下发的界面语言优先于自动检测（'auto' 时保持检测结果）
          if (summary && typeof summary.uiLocale === 'string' && summary.uiLocale !== 'auto') setLocale(summary.uiLocale)
          setState({ loading: false, error: '', entries, summary, dayList })
        } catch (error) {
          if (mine !== seq.current) return
          // 保留已有内容（2026-12-04 评审 C2）：原来这里把 dayList / summary 清空，
          // 一次 API 抖动后切回「近期」整块时间轴就没了。
          setState((prev) => ({ ...prev, loading: false, error: String((error && error.message) || error) }))
        }
      }, [])

      useEffect(() => {
        void load(view, query)
      }, [view, load, retryTick])

      // 换视图或重试时把分页拨回第一页：否则从长列表切走再切回来，
      // 首屏会直接铺 200 条 —— 正好把分页要省的那笔渲染又花掉。
      useEffect(() => {
        setPage(1)
      }, [view, retryTick])

      const submit = useCallback(
        (event) => {
          if (event && event.preventDefault) event.preventDefault()
          void load(view, query)
        },
        [load, view, query],
      )

      // 标签与正文必须用**同一帧的** locale 取文案（2026-12-04 实机：标签是英文、正文是中文）。
      // 读者可能是模块级 currentLocale 在首次渲染时还没落到宿主语言（那时 summary 还没到），
      // 而正文的多数文案在后续渲染才取到中文。这里直接用本帧的 resolvedLocale，不读全局。
      const tabText = (key) => {
        const table = resolvedLocale === 'zh' ? I18N.zh : I18N.en
        return table[key] || I18N.en[key] || key
      }
      const tabs = [
        ['recent', tabText('recent')],
        ['search', tabText('search')],
        ['related', tabText('related')],
        ['facts', tabText('facts')],
        ['arcs', tabText('arcs')],
        ['graph', tabText('graph')],
      ]
      const summary = state.summary
      // 「近期」分页：数据早就拿到了（recent 拉 200 条是为了不丢整天），
      // 首屏只铺前 RECENT_PAGE_SIZE 条，剩余靠「加载更多」本地切片展开。
      const recentBuckets = view === 'recent' ? toBuckets(state.dayList, state.entries) : []
      const recentTotal = countBuckets(recentBuckets)
      const recentLimit = page * RECENT_PAGE_SIZE
      const recentShown = countBuckets(sliceBuckets(recentBuckets, recentLimit))

      return h(
        'div',
        {
          style: {
            display: 'flex',
            flexDirection: 'column',
            height: '100%',
            minHeight: 0,
            padding: '0 10px',
            color: T.fg,
            fontFamily: 'inherit',
            boxSizing: 'border-box',
          },
        },
        h(
          'div',
          {
            // tab 组语义（评审 C5）：读屏器靠 role=tablist/tab + aria-selected
            // 才知道「这是一排互斥视图，当前在第几个」，光有 button 只是个按钮堆。
            role: 'tablist',
            'aria-label': T2('title'),
            style: {
              display: 'flex',
              gap: 6,
              padding: '8px 0',
              borderBottom: '1px solid ' + T.line,
              flex: '0 0 auto',
            },
          },
          tabs.map(([key, label]) =>
            h(
              'button',
              {
                key,
                type: 'button',
                role: 'tab',
                'aria-selected': view === key ? 'true' : 'false',
                onClick: () => {
                  if (key === view) setRetryTick((value) => value + 1)
                  else setView(key)
                },
                style: {
                  padding: '3px 10px',
                  fontSize: 12,
                  lineHeight: 1.6,
                  borderRadius: 999,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  border: '1px solid ' + (view === key ? T.accent : T.line),
                  background: view === key ? T.accent : 'transparent',
                  color: view === key ? T.onAccent : T.fg,
                },
              },
              label,
            ),
          ),
        ),
        view === 'recent'
          ? h(
              'div',
              { style: { color: T.faint, fontSize: 11, padding: '6px 0', flex: '0 0 auto' } },
              summary ? tf('summaryStats', summary.entries, summary.edges, summary.todayEntries) : '',
            )
          : view === 'facts' || view === 'arcs' || view === 'graph'
            ? h(
                'div',
                { style: { color: T.faint, fontSize: 11, padding: '6px 0', flex: '0 0 auto' } },
                view === 'facts'
                  ? T2('factsHint')
                  : view === 'arcs'
                    ? T2('arcsHint')
                    : T2('graphHint'),
              )
            : h(
              'form',
              { onSubmit: submit, style: { display: 'flex', gap: 6, padding: '8px 0', flex: '0 0 auto' } },
              h('input', {
                value: query,
                onChange: (event) => setQuery(event.target.value),
                placeholder: view === 'search' ? T2('searchPlaceholder') : T2('relatedPlaceholder'),
                style: {
                  flex: 1,
                  minWidth: 0,
                  padding: '4px 8px',
                  fontSize: 12,
                  fontFamily: 'inherit',
                  color: T.fg,
                  background: T.chip,
                  border: '1px solid ' + T.line,
                  borderRadius: 6,
                  outline: 'none',
                },
              }),
              h(
                'button',
                {
                  type: 'submit',
                  style: {
                    padding: '4px 10px',
                    fontSize: 12,
                    fontFamily: 'inherit',
                    cursor: 'pointer',
                    borderRadius: 6,
                    border: '1px solid ' + T.line,
                    background: T.surface,
                    color: T.fg,
                  },
                },
                T2('searchAction'),
              ),
            ),
        h(
          'div',
          {
            // 异步内容必须自报家门（评审 C5）：加载 / 出错 / 空态都是「页面没变但内容变了」，
            // 读屏器不会主动念区域内的变化，加 aria-live 才会被播报；
            // aria-busy 让「还在读」与「读完了没东西」区分开。
            'aria-live': 'polite',
            'aria-busy': state.loading ? 'true' : 'false',
            role: 'region',
            'aria-label': T2('title'),
            style: { flex: 1, overflowY: 'auto', minHeight: 0, paddingBottom: 8 },
          },
          state.loading
            ? h('div', { style: { color: T.faint, fontSize: 12, padding: 12 } }, T2('loading'))
            : state.error
              ? h(
                  'div',
                  { style: { color: T.dim, fontSize: 12, padding: 12, lineHeight: 1.6 } },
                  T2('readFailed'),
                  h('code', { style: { fontSize: 11, wordBreak: 'break-all' } }, state.error),
                  h(
                    'button',
                    {
                      type: 'button',
                      onClick: () => setRetryTick((value) => value + 1),
                      style: {
                        display: 'block',
                        marginTop: 8,
                        padding: '4px 12px',
                        borderRadius: 6,
                        border: '1px solid ' + T.line,
                        background: 'transparent',
                        color: T.fg,
                        fontSize: 12,
                        cursor: 'pointer',
                      },
                    },
                    T2('retry'),
                  ),
                )
              : state.entries.length === 0
                ? h(
                    'div',
                    { style: { color: T.faint, fontSize: 12, padding: 12, lineHeight: 1.6 } },
                    view === 'recent'
                      ? summary && summary.entries > 0
                        ? tf('emptyRecentWithCount', summary.entries)
                        : T2('emptyRecent')
                      : view === 'facts'
                        ? T2('emptyFacts')
                        : view === 'arcs'
                          ? T2('emptyArcs')
                          : view === 'graph'
                            ? T2('emptyGraph')
                          : nextQueryHint(view, query),
                  )
                : view === 'facts'
                  ? state.entries.map((fact) => h(FactRow, { key: fact.id, fact, onSelect: focusOn, highlight }))
                  : view === 'arcs'
                    ? state.entries.map((arc) => h(ArcRow, { key: arc.id, arc, onSelect: focusOn }))
                    : view === 'graph'
                      ? h(
                          'div',
                          null,
                          h(GraphView, {
                            data: state.entries[0],
                            focus: focus,
                            onClear: () => setFocus(''),
                            onNodeClick: nodeClick,
                          }),
                          h(FactsBars, { data: state.entries[0]?.viz?.facts }),
                          h(DailyBars, {
                            data: state.entries[0]?.viz?.daily,
                            dropped: state.summary?.dropped,
                          }),
                          h(ArcSpans, { data: state.entries[0]?.viz?.arcs, axis: state.entries[0]?.viz?.daily }),
                        )
                    : view === 'search' || view === 'related'
                      ? h(
                          'div',
                          null,
                          state.entries.map((entry, index) =>
                            h(SearchRow, { key: (entry && (entry.ref || entry.id || entry.title)) || index, entry }),
                          ),
                        )
                      : h(
                          'div',
                          null,
                          h(WeekDigest, { dayList: state.dayList, digest: summary && summary.digest }),
                          renderTimeline(state.dayList, state.entries, recentLimit),
                          // 本地切片：点一下只是多渲染 30 条，不再打接口（零往返）
                          recentShown < recentTotal
                            ? h(
                                'button',
                                {
                                  type: 'button',
                                  onClick: () => setPage((value) => value + 1),
                                  style: {
                                    display: 'block',
                                    width: '100%',
                                    margin: '10px 0 4px',
                                    padding: '6px 10px',
                                    fontSize: 12,
                                    fontFamily: 'inherit',
                                    cursor: 'pointer',
                                    borderRadius: 6,
                                    border: '1px solid ' + T.line,
                                    background: T.surface,
                                    color: T.fg,
                                  },
                                },
                                T2('loadMore') + ' (' + (recentTotal - recentShown) + ')',
                              )
                            : null,
                        ),
        ),
      )
    }

    class Boundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }

      /** 复位：面板出错后给宿主一个「重试」入口，否则一次异常要重启 DSH。 */
      reset = () => this.setState({ error: null })

      static getDerivedStateFromError(error) {
        return { error }
      }

      render() {
        if (this.state.error) {
          return h(
            'div',
            { style: { padding: 12, fontSize: 12, color: T.dim, lineHeight: 1.6 } },
            h('div', null, T2('error')),
            h(
              'div',
              { style: { marginTop: 4, color: T.faint, wordBreak: 'break-all' } },
              String((this.state.error && this.state.error.message) || this.state.error),
            ),
            // 复位入口：没有它，一次异常会让面板在本次宿主生命周期内永久报废
            h(
              'button',
              {
                type: 'button',
                onClick: this.reset,
                style: {
                  marginTop: 10,
                  padding: '3px 10px',
                  fontSize: 12,
                  fontFamily: 'inherit',
                  cursor: 'pointer',
                  borderRadius: 6,
                  border: '1px solid ' + T.line,
                  background: T.surface,
                  color: T.fg,
                },
              },
              T2('retry'),
            ),
          )
        }
        return this.props.children
      }
    }

    const Body = () => h(Boundary, null, h(Panel))

    return {
      inject: ['slots', 'sidebarRightTabs', 'sidebarRight', 'locale'],
      apply(ctx) {
        runtimeCtx = ctx
        try {
          console.info(TAG, 'client v' + VERSION + ' loaded')
        } catch {
          /* ignore */
        }

        ctx.effect(() =>
          ctx.inject(['sidebarRightTabs', 'sidebarRight'], (injected) => {
            const tabs = injected.get('sidebarRightTabs')
            if (!tabs || typeof tabs.register !== 'function') return
            const disposers = []
            try {
              disposers.push(
                tabs.register({
                  id: IMPL_ID,
                  kind: KIND,
                  keepMounted: true,
                  priority: 'extension',
                  title: () => T2('title'),
                  // icon 必须给：不给的话宿主会用默认的 CubeGlyph（一个立方体占位符）
                  guide: [{ id: KIND, order: 60, title: () => T2('title'), icon: ChronicleIcon }],
                }),
              )
            } catch (error) {
              console.warn(TAG, 'tab type registration failed:', (error && error.message) || error)
              return
            }

            // 正文：宿主按 id 还是按 kind 分发没有文档，两个 key 都注册。
            // 两个不同 key 不冲突；命中哪个都能渲染，避免"tab 在、内容空"。
            for (const key of [IMPL_ID, KIND]) {
              try {
                disposers.push(
                  ctx.slots.inject('sidebar.right.pane.tab', () =>
                    ctx.slots.register({ name: 'sidebar.right.pane.tab', key }, Body),
                  ),
                )
                disposers.push(
                  ctx.slots.inject('sidebar.right.pane.tab.title', () =>
                    ctx.slots.register({ name: 'sidebar.right.pane.tab.title', key }, () =>
                      // 标签 chip 里只有这个槽的内容（宿主不加图标），
                      // 所以「标签前的图标」就得自己画在这里。
                      h(
                        'span',
                        { style: { display: 'inline-flex', alignItems: 'center', gap: 6 } },
                        h(ChronicleIcon, { size: 16 }),
                        h('span', { style: { fontSize: 12 } }, T2('title')),
                      ),
                    ),
                  ),
                )
              } catch (error) {
                console.warn(TAG, 'panel slot registration failed (key=' + key + '):', (error && error.message) || error)
              }
            }

            return () => {
              for (const dispose of disposers) {
                try {
                  if (typeof dispose === 'function') dispose()
                } catch {
                  /* ignore */
                }
              }
            }
          }),
        )
      },
    }
  },
})
