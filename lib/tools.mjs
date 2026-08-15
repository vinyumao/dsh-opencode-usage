// dsh-opencode-usage host: the agent tool.
//
// The tool object is written in the raw ToolDefinition shape the host's
// `ctx.tools.register` accepts (standard JSON Schema in `output.schema`, a
// `render` projection, and `execute`), instead of being built with
// `defineTool` from '@deepseek-ai/dsh-tools'. That keeps this package free of
// ANY runtime import of @deepseek-ai/* SDK packages, so it loads regardless
// of installation mode — npm-registry installs, `dsh plugin add <git-url>`
// vendoring into a workspace `vendor/` dir, or a plain directory include —
// without needing the SDK resolvable from the plugin's own node_modules.

import { formatRemaining } from './usage.mjs'

/** Empty parameters root (this tool takes no arguments). */
const EMPTY_PARAMS = {
  type: 'object',
  additionalProperties: false,
  properties: {},
}

/** Canonical output schema for the usage snapshot (standard JSON Schema). */
const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ok: { type: 'boolean' },
    error: { type: 'string' },
    fetchedAt: { type: 'integer' },
    baseUrl: { type: 'string' },
    windows: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          key: { type: 'string' },
          label: { type: 'string' },
          status: { type: 'string' },
          percent: { type: 'number' },
          resetsInSeconds: { type: 'integer' },
        },
        required: ['key', 'label', 'status'],
      },
    },
  },
  required: ['ok', 'windows'],
}

/**
 * Build the opencode_go_usage tool in raw registrable shape.
 * @param {object} deps - { fetch: (config) => Promise<parsed>, getConfig: () => Promise<config> }.
 * @returns {object} a ToolDefinition-shaped object for ctx.tools.register.
 */
export function opencodeUsageTool(deps) {
  return {
    name: 'opencode_go_usage',
    description: '查询 OpenCode Go 套餐的用量余额：滚动用量 / 每周用量 / 每月用量的已用百分比与重置倒计时。' +
      '触发词：余额、用量、quota、opencode-go 套餐。无参数。',
    parameters: EMPTY_PARAMS,
    output: {
      schema: OUTPUT_SCHEMA,
      render: (_args, value) => {
        if (!value.ok) {
          return [{ type: 'text', text: `[opencode_go_usage] 查询失败：${value.error ?? '未知错误'}` }]
        }
        const windows = Array.isArray(value.windows) ? value.windows : []
        const lines = windows.map((w) => {
          const percent = w.percent === null || w.percent === undefined ? '?' : `${w.percent}%`
          return `${w.label}：${percent}，重置于 ${formatRemaining(w.resetsInSeconds ?? null)}`
        })
        const head = `OpenCode Go 用量（${value.baseUrl ?? 'opencode.ai/zen/go'}）`
        return [{ type: 'text', text: [head, ...lines, `抓取时间：${new Date(value.fetchedAt ?? Date.now()).toLocaleString('zh-CN')}`].join('\n') }]
      },
    },
    async execute() {
      try {
        const config = await deps.getConfig()
        const parsed = await deps.fetch(config)
        return {
          ok: true,
          fetchedAt: parsed.fetchedAt,
          baseUrl: config.baseUrl,
          windows: parsed.windows,
        }
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        }
      }
    },
  }
}
