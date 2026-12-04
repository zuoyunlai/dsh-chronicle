/**
 * 适配器：Claude Code 会话（~/.claude/projects/**\/*.jsonl）→ 起居注事件行。
 *
 * 为什么单独一层（2026-12-04 评审 §6.4）：采集是唯一与宿主耦合的点；
 * 「事件 JSONL → 收口 → 台账」本身与 harness 无关。这里只做格式转换，
 * 不碰任何 IO，便于用真实样本做回归。
 *
 * 实测格式（Claude Code 2.1.x，2026-11-20 本机样本）：
 *   {type:'user', message:{role:'user', content: string | [{type:'tool_result', content, is_error?}]},
 *    timestamp, sessionId, cwd, isSidechain}
 *   {type:'assistant', message:{role:'assistant', model, content:[{type:'thinking'|'text'|'tool_use', ...}]},
 *    timestamp, sessionId, cwd, isSidechain}
 * 规则对齐 ingest.js 的既有口径：思考块丢弃；成功的 tool_result 只留 ok、失败的留正文。
 */
import { basename } from 'node:path'
import { dayKey } from '../time.js'

/** cwd → 工作区名（与 backfill.js 同一口径：末段；反斜杠也认）。 */
export function workspaceOfCwd(cwd) {
  const value = String(cwd || '').trim()
  if (!value) return 'unknown'
  const name = basename(value.replace(/\\/g, '/'))
  return name || 'unknown'
}

/**
 * 解析一个 Claude Code 会话文件。
 * @param {string} text 整个 jsonl 文本
 * @param {{ skipSidechain?: boolean }} [options]
 * @returns {{ rows: Array<object>, skipped: number, sessions: string[] }}
 */
export function parseClaudeCodeSession(text, { skipSidechain = true } = {}) {
  const rows = []
  const sessions = new Set()
  let skipped = 0
  let seq = 0
  for (const line of String(text || '').split('\n')) {
    if (!line.trim()) continue
    let record
    try {
      record = JSON.parse(line)
    } catch {
      skipped += 1
      continue
    }
    const sid = String(record.sessionId || '')
    if (!sid) {
      skipped += 1
      continue
    }
    if (skipSidechain && record.isSidechain) {
      skipped += 1
      continue
    }
    const ts = String(record.timestamp || '')
    const parsed = Date.parse(ts)
    if (!Number.isFinite(parsed)) {
      skipped += 1
      continue
    }
    const day = dayKey(parsed)
    const ws = workspaceOfCwd(record.cwd)
    const message = record.message || {}
    const blocks = Array.isArray(message.content) ? message.content : [{ type: 'text', text: message.content }]
    sessions.add(sid)
    for (const block of blocks) {
      if (!block || typeof block !== 'object') continue
      if (block.type === 'thinking') {
        skipped += 1 // 思考块不进日志（与 ingest 口径一致）
        continue
      }
      seq += 1
      const base = { v: 1, sid, seq, ts, ws, day }
      if (block.type === 'text') {
        const value = String(block.text || '').trim()
        if (!value) continue
        rows.push({
          ...base,
          kind: record.type === 'assistant' ? 'assistant' : 'user',
          text: value,
          chars: value.length,
        })
        continue
      }
      if (block.type === 'tool_use') {
        const input = block.input || {}
        const arg = String(input.file_path || input.path || input.command || input.pattern || '').slice(0, 300)
        rows.push({ ...base, kind: 'tool', tool: String(block.name || 'tool'), arg, path: arg })
        continue
      }
      if (block.type === 'tool_result') {
        // 成功的只留 ok（正文与产物无关，见 ingest.js 的 D2 口径）；失败的留正文便于回答"那天为什么失败"
        const failed = Boolean(block.is_error)
        rows.push({
          ...base,
          kind: 'toolresult',
          ok: !failed,
          ...(failed ? { text: String(block.content || '').slice(0, 400) } : {}),
        })
        continue
      }
      skipped += 1
    }
  }
  return { rows, skipped, sessions: [...sessions] }
}
