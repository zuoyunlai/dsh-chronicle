#!/usr/bin/env node
/**
 * dsh-chronicle 独立 CLI（2026-12-04 评审 §6.4 的第一步）。
 *
 * 为什么要有：采集层是唯一与宿主耦合的点（session/event 订阅 + 回捞）。
 * 「事件 JSONL → 收口 → 台账」这一段本身不依赖 DSH —— 抽成 CLI 之后，
 * 任何 harness（Claude Code / Codex / Cursor）只要能把会话写成同一事件格式，
 * 就能复用同一套收口与台账，不必装插件。
 *
 * 用法：
 *   node bin/chronicle.mjs close 2026-12-03 --data ~/.dsh/dsh-chronicle --vault ~/dsh-chronicle-vault
 *   node bin/chronicle.mjs --help
 *
 * 环境变量默认值：DSH_CHRONICLE_DATA / DSH_CHRONICLE_VAULT（与插件同目录约定）。
 */
import { homedir } from 'node:os'
import { join } from 'node:path'
import { closeDay } from '../lib/close.js'

const HELP = `dsh-chronicle CLI（独立收口，不需要 DSH 宿主）

用法：
  chronicle close <YYYY-MM-DD> [--data DIR] [--vault DIR] [--floor N] [--no-git]

参数：
  --data DIR   私有数据目录（含 events/<day>.jsonl）；默认 $DSH_CHRONICLE_DATA 或 ~/.dsh/dsh-chronicle
  --vault DIR  产物目录；默认 $DSH_CHRONICLE_VAULT 或 ~/dsh-chronicle-vault
  --floor N    折叠门槛（默认 3）
  --no-git     不本地提交 vault

退出码：0 成功；1 参数错/没有事件；2 收口失败。
`

/** 解析 argv（不引第三方库）。@returns {{command:string, day:string, opts:object}|null} */
export function parseArgs(argv) {
  const args = argv.slice(2)
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) return null
  const command = args[0]
  const day = args[1] && /^\d{4}-\d{2}-\d{2}$/.test(args[1]) ? args[1] : ''
  const opts = { floor: 3, git: true }
  for (let i = 2; i < args.length; i += 1) {
    const key = args[i]
    if (key === '--data') opts.data = args[++i]
    else if (key === '--vault') opts.vault = args[++i]
    else if (key === '--floor') opts.floor = Number(args[++i]) || 3
    else if (key === '--no-git') opts.git = false
  }
  return { command, day, opts }
}

/**
 * 跑一次收口。返回退出码（便于测试直接调用，不必起子进程）。
 * @param {string[]} argv 完整 argv（含 node 与脚本路径）
 * @param {Record<string,string>} [env]
 */
export async function run(argv, env = process.env) {
  const parsed = parseArgs(argv)
  if (!parsed) {
    process.stdout.write(HELP)
    return 0
  }
  const { command, day, opts } = parsed
  if (command !== 'close' || !day) {
    process.stderr.write(`未知命令或缺少日期：${command} ${day || ''}\n\n${HELP}`)
    return 1
  }
  const dataDir = opts.data || env.DSH_CHRONICLE_DATA || join(env.DSH_HOME || join(homedir(), '.dsh'), 'dsh-chronicle')
  const vaultDir = opts.vault || env.DSH_CHRONICLE_VAULT || join(homedir(), 'dsh-chronicle-vault')
  try {
    const result = await closeDay({ dataDir, vaultDir, day, floor: opts.floor, gitCommit: Boolean(opts.git) })
    if (!result.closed) {
      process.stderr.write(`没有收口：${result.reason || 'no-events'}（${day}）\n`)
      return 1
    }
    process.stdout.write(
      `${day} → ${result.week} · ${result.entries} 条 · 打分 ${result.scoring} · ${result.path}\n`,
    )
    return 0
  } catch (error) {
    process.stderr.write(`收口失败：${(error && error.message) || error}\n`)
    return 2
  }
}

const isMain = import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` ||
  process.argv[1]?.endsWith('chronicle.mjs')
if (isMain) {
  run(process.argv).then((code) => process.exit(code))
}
