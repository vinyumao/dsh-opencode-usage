// dsh-opencode-usage host: the agent tool. Talks to the same fetch path the
// web badge uses, so a usage snapshot queried in chat matches the badge.

import { defineTool } from '@deepseek-ai/dsh-tools'
import { formatRemaining, renderSummary } from './usage.mjs'

/**
 * Build the opencode_go_usage tool.
 * @param {object} deps - { fetch: (config) => Promise<parsed>, getConfig: () => Promise<config> }.
 * @returns the defineTool result.
 */
export function opencodeUsageTool(deps) {
  return defineTool({
    name: 'opencode_go_usage',
    description: '查询 OpenCode Go 套餐的用量余额：滚动用量 / 每周用量 / 每月用量的已用百分比与重置倒计时。' +
      '触发词：余额、用量、quota、opencode-go 套餐。无参数。',
    parameters: {},
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          ok: { type: 'boolean', required: true },
          error: { type: 'string' },
          fetchedAt: { type: 'integer' },
          baseUrl: { type: 'string' },
          windows: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                key: { type: 'string', required: true },
                label: { type: 'string', required: true },
                status: { type: 'string', required: true },
                percent: { type: 'number' },
                resetsInSeconds: { type: 'integer' },
              },
            },
          },
        },
      },
      render: (_args, value) => {
        if (!value.ok) {
          return [{ type: 'text', text: `[opencode_go_usage] 查询失败：${value.error ?? '未知错误'}` }]
        }
        const windows = value.windows ?? []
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
  })
}

export { renderSummary }
