/**
 * 从 client.js 的 I18N 表生成 locale/zh.json 与 locale/en.json。
 *
 * 为什么不是反向（先 lib/i18n.mjs 再 client import）：client.js 由宿主以
 * **经典脚本**方式装载（`window.__ModuleLoader__.load`），测试也按脚本求值 ——
 * 它不能写 `import`（实测 22 条面板用例全红：Cannot use import statement outside a module）。
 * 所以内联表是离线兜底与真源，locale/*.json 是它的**派生物**，供宿主端点下发。
 * 两边内容必须一致：`node scripts/gen-locale.mjs --check` 会做漂移检查。
 */
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const clientPath = fileURLToPath(new URL('../client.js', import.meta.url))

/** 从 client.js 源码里取出 I18N 对象（括号配对，不依赖 AST）。 */
export function extractI18N(source) {
  const start = source.indexOf('const I18N = {')
  if (start < 0) throw new Error('client.js 里找不到 I18N 表')
  const i = source.indexOf('{', start)
  let depth = 0
  for (let j = i; j < source.length; j += 1) {
    if (source[j] === '{') depth += 1
    else if (source[j] === '}') {
      depth -= 1
      if (depth === 0) return new Function(`return ${source.slice(i, j + 1)}`)()
    }
  }
  throw new Error('I18N 表括号不配对')
}

const source = await readFile(clientPath, 'utf8')
const I18N = extractI18N(source)
const check = process.argv.includes('--check')
let drift = false
for (const lang of ['zh', 'en']) {
  const path = new URL(`../locale/${lang}.json`, import.meta.url)
  let previous = {}
  try {
    previous = JSON.parse(await readFile(path, 'utf8'))
  } catch {
    previous = {}
  }
  const merged = { ...(previous.meta ? { meta: previous.meta } : {}), ...I18N[lang] }
  const text = `${JSON.stringify(merged, null, 2)}\n`
  if (check) {
    const current = await readFile(path, 'utf8').catch(() => '')
    if (current !== text) {
      drift = true
      console.error(`${lang}: locale 文件与 client 内联表不一致（跑 node scripts/gen-locale.mjs 重新生成）`)
    }
  } else {
    await writeFile(path, text, 'utf8')
    console.log(`${lang}: ${Object.keys(merged).length} keys`)
  }
}
if (check && !drift) console.log('locale 文件与内联表一致')
if (check && drift) process.exit(1)
