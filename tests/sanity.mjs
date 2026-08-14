// Quick sanity check for dsh-opencode-usage pure logic (no dsh runtime).
import { parseUsage, formatRemaining, renderSummary, usageEndpoint } from '../lib/usage.mjs'
import { UsageConfigStore } from '../lib/config.mjs'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let failed = 0
function assert(name, cond, detail = '') {
  if (cond) console.log(`ok   ${name}`)
  else { failed++; console.error(`FAIL ${name} ${detail}`) }
}

// 1. parseUsage with the documented shape
const sample = {
  usage: {
    rolling: { status: 'ok', percent: 0, resetsAt: new Date(Date.now() + 3 * 3600 * 1000 + 20 * 60 * 1000).toISOString() },
    weekly: { status: 'ok', percent: 0, resetsAt: new Date(Date.now() + 2 * 86400 * 1000 + 9 * 3600 * 1000).toISOString() },
    monthly: { status: 'ok', percent: 0, resetsAt: new Date(Date.now() + 30 * 86400 * 1000 + 22 * 3600 * 1000).toISOString() },
  },
}
const parsed = parseUsage(sample)
assert('parseUsage windows count', parsed.windows.length === 3)
assert('parseUsage keys order', parsed.windows.map(w => w.key).join(',') === 'rolling,weekly,monthly')
assert('parseUsage percent', parsed.windows.every(w => w.percent === 0))
assert('parseUsage resetsInSeconds set', parsed.windows.every(w => typeof w.resetsInSeconds === 'number'))
console.log('      ', renderSummary(parsed))

// 2. defensive parse: bare windows, resetsInSeconds form, one error-status
const bare = parseUsage({ rolling: { percent: 12, resetsInSeconds: 60 }, weekly: { status: 'err' } })
assert('bare + resetsInSeconds', bare.windows.length === 2 && bare.windows[0].percent === 12 && bare.windows[0].resetsInSeconds === 60)
assert('err-status window kept with unknown percent', bare.windows[1].key === 'weekly' && bare.windows[1].percent === null)
assert('absent window skipped', bare.windows.every(w => w.key !== 'monthly'))

// 3. empty payload throws
let threw = false
try { parseUsage({}) } catch { threw = true }
assert('empty payload throws', threw)

// 4. formatRemaining
assert('fmt hours+min', formatRemaining(3 * 3600 + 20 * 60) === '3 小时 20 分钟')
assert('fmt days+hours', formatRemaining(2 * 86400 + 9 * 3600) === '2 天 9 小时')
assert('fmt days+hours (monthly)', formatRemaining(30 * 86400 + 22 * 3600) === '30 天 22 小时')
assert('fmt null', formatRemaining(null) === '未知')
assert('fmt zero', formatRemaining(0) === '已重置')
assert('fmt under minute', formatRemaining(30) === '不足 1 分钟')

// 5. usageEndpoint
assert('endpoint join', usageEndpoint('https://opencode.ai/zen/go/') === 'https://opencode.ai/zen/go/v1/usage')

// 6. config store round trip
const dir = mkdtempSync(join(tmpdir(), 'dsh-og-usage-'))
const store = new UsageConfigStore(join(dir, 'config.json'))
const before = await store.get()
assert('default baseUrl', before.baseUrl === 'https://opencode.ai/zen/go')
assert('default refresh', before.refreshSeconds === 300)
await store.update({ apiKey: 'sk-test', baseUrl: ' https://opencode.ai/zen/go ', refreshSeconds: 60 })
const after = await store.get()
assert('update apiKey', after.apiKey === 'sk-test')
assert('update baseUrl trimmed', after.baseUrl === 'https://opencode.ai/zen/go')
assert('update refresh', after.refreshSeconds === 60)
await store.update({ apiKey: '' })
assert('empty apiKey keeps stored', (await store.get()).apiKey === 'sk-test')
await store.update({ apiKey: 'CLEAR' })
assert('CLEAR apiKey removes stored', (await store.get()).apiKey === undefined)
const pub = await store.public()
assert('public redacted', pub.hasApiKey === false && !('apiKey' in pub))

console.log(failed === 0 ? '\nALL PASS' : `\n${failed} FAILED`)
process.exit(failed === 0 ? 0 : 1)
