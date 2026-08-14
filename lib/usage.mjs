// dsh-opencode-usage host: upstream usage fetching and parsing.
//
// The upstream endpoint is the OpenCode Go subscription quota API:
//
//   GET https://opencode.ai/zen/go/v1/usage
//   Authorization: Bearer <API_KEY>     (the regular Anthropic-compatible key)
//
// It is NOT part of the official public documentation — it was surfaced by
// the cc-switch community (github.com/farion1231/cc-switch#6433). Documented
// response shape:
//
//   { "usage": {
//       "rolling": { "status": "ok", "percent": 4, "resetsAt": "…Z" },
//       "weekly":  { "status": "ok", "percent": 3, "resetsAt": "…Z" },
//       "monthly": { "status": "ok", "percent": 1, "resetsAt": "…Z" } } }
//
// percent is the used share (0–100), resetsAt an ISO timestamp. Parsing here
// is defensive: both `usage.` prefixed and bare windows are accepted, both
// `resetsAt` and numeric `resetsInSeconds` forms, and malformed windows are
// skipped rather than failing the whole response.

import { DEFAULT_TIMEOUT_MS } from './config.mjs'

/** The three quota windows the Go plan exposes, in display order. */
export const WINDOW_KEYS = ['rolling', 'weekly', 'monthly']

/** Human-readable labels for each window (zh, matching the opencode dashboard). */
export const WINDOW_LABELS = {
  rolling: '滚动用量',
  weekly: '每周用量',
  monthly: '每月用量',
}

/** One parsed quota window. */
export function windowShape() {
  return {
    key: '',
    label: '',
    status: 'ok',
    percent: null,
    resetsInSeconds: null,
  }
}

/** Build the upstream URL: base without trailing slash + '/v1/usage'. */
export function usageEndpoint(baseUrl) {
  return String(baseUrl).replace(/\/+$/, '') + '/v1/usage'
}

/**
 * Fetch and parse the usage from the upstream gateway.
 * @param {object} options - { apiKey, baseUrl, timeoutMs }.
 * @returns {Promise<object>} { windows, fetchedAt, raw }.
 */
export async function fetchUsage({ apiKey, baseUrl, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  if (!apiKey) {
    throw new Error('未配置 OpenCode Go API key：请在用量卡片中填写，或设置环境变量 OPENCODE_GO_API_KEY')
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const url = usageEndpoint(baseUrl)
    let res
    try {
      res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'User-Agent': 'dsh-opencode-usage/1.0',
          Accept: 'application/json',
        },
        signal: controller.signal,
        // fetch follows redirects by default; explicit for clarity.
        redirect: 'follow',
      })
    } catch (error) {
      throw new Error(`请求 OpenCode Go 用量接口失败：${error instanceof Error ? error.message : String(error)}`)
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => '')
      throw new Error(`OpenCode Go 用量接口返回 HTTP ${res.status}${detail ? `：${detail.slice(0, 200)}` : ''}`)
    }
    let json
    try {
      json = await res.json()
    } catch {
      throw new Error('OpenCode Go 用量接口返回了非 JSON 响应')
    }
    return parseUsage(json)
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Parse a raw usage JSON payload into normalized windows.
 * @param {unknown} json - the upstream response body.
 * @returns {object} { windows, fetchedAt, raw }.
 * @throws when no window could be parsed at all.
 */
export function parseUsage(json) {
  const root = json && typeof json === 'object' ? json : {}
  const u = root.usage && typeof root.usage === 'object' ? root.usage : root
  const windows = []
  for (const key of WINDOW_KEYS) {
    const w = u[key]
    // Keep every window that has an object shape (even a non-'ok' status is
    // surfaced as an unknown percentage rather than dropped), so the badge
    // always shows the full three-window picture.
    if (!w || typeof w !== 'object') continue
    const status = typeof w.status === 'string' ? w.status : 'ok'
    const percent = typeof w.percent === 'number' && Number.isFinite(w.percent) ? w.percent : null
    let resetsInSeconds = null
    if (typeof w.resetsInSeconds === 'number' && Number.isFinite(w.resetsInSeconds)) {
      resetsInSeconds = Math.max(0, Math.floor(w.resetsInSeconds))
    } else if (typeof w.resetsAt === 'string') {
      const ms = Date.parse(w.resetsAt)
      if (Number.isFinite(ms)) {
        resetsInSeconds = Math.max(0, Math.floor((ms - Date.now()) / 1000))
      }
    }
    windows.push({
      key,
      label: WINDOW_LABELS[key] ?? key,
      status,
      percent,
      resetsInSeconds,
    })
  }
  if (windows.length === 0) {
    const snippet = JSON.stringify(root).slice(0, 300)
    throw new Error(`无法从响应中解析用量窗口：${snippet || '(空响应)'}`)
  }
  return { windows, fetchedAt: Date.now(), raw: root }
}

/**
 * Format a countdown in seconds as Chinese text, e.g. 3 小时 20 分钟 /
 * 2 天 9 小时 / 30 天 22 小时.
 * @param {number|null} seconds - remaining seconds.
 * @returns {string} formatted text.
 */
export function formatRemaining(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '未知'
  if (seconds <= 0) return '已重置'
  const d = Math.floor(seconds / 86400)
  const h = Math.floor((seconds % 86400) / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const parts = []
  if (d > 0) parts.push(`${d} 天`)
  if (h > 0) parts.push(`${h} 小时`)
  if (m > 0) parts.push(`${m} 分钟`)
  if (parts.length === 0) return '不足 1 分钟'
  return parts.join(' ')
}

/**
 * Render one usage fetch as a compact one-line summary (agent-facing text).
 * @param {object} parsed - the parseUsage result.
 * @returns {string} summary line.
 */
export function renderSummary(parsed) {
  return parsed.windows
    .map((w) => {
      const percent = w.percent === null ? '?' : `${w.percent}%`
      return `${w.label} ${percent}（重置于 ${formatRemaining(w.resetsInSeconds)}）`
    })
    .join(' · ')
}
