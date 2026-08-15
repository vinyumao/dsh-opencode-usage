// dsh-opencode-usage host: plugin configuration store.
//
// Persistence: one JSON document at ~/.dsh/dsh-opencode-usage.json (chmod
// 0600, mirroring the dsh-ssh store convention). Resolution order for the API
// key: stored document field -> OPENCODE_GO_API_KEY environment variable ->
// none. The environment variable is the same one the DSH model provider
// config (settings.yaml llm-pi-ai.providers.opencode-go.apiKeyEnv) uses, so a
// user who already talks to opencode-go through DSH gets the plugin working
// with zero extra configuration.

import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { chmodSync, existsSync } from 'node:fs'

/** Config file path (injectable for tests). */
export const DEFAULT_CONFIG_PATH = join(homedir(), '.dsh', 'dsh-opencode-usage.json')

/** The upstream API key environment variable the DSH provider config uses. */
export const API_KEY_ENV = 'OPENCODE_GO_API_KEY'

/** Default OpenCode Go gateway base URL (the subscription plan endpoint). */
export const DEFAULT_BASE_URL = 'https://opencode.ai/zen/go'

/** Default auto-refresh interval for the browser badge, in seconds. */
export const DEFAULT_REFRESH_SECONDS = 300

/**
 * Default web usage dashboard URL ('' = the opencode button stays hidden
 * until the user configures their own workspace URL). The web dashboard path
 * is https://opencode.ai/workspace/<workspace-id>/go where <workspace-id>
 * is the user's own workspace ULID — account-specific, so it must never be
 * hard-coded in the plugin source.
 */
export const DEFAULT_WEB_USAGE_URL = ''

/** Upstream fetch timeout in milliseconds. */
export const DEFAULT_TIMEOUT_MS = 15000

/**
 * Configuration store: read/merge/persist the plugin document.
 */
export class UsageConfigStore {
  constructor(path = DEFAULT_CONFIG_PATH) {
    this.path = path
  }

  /** Absolute path of the stored document. */
  get filePath() {
    return this.path
  }

  /** Read the stored document (absent or malformed -> empty). */
  async readDocument() {
    try {
      const raw = await readFile(this.path, 'utf8')
      const parsed = JSON.parse(raw)
      if (typeof parsed === 'object' && parsed !== null) return parsed
      return {}
    } catch {
      return {}
    }
  }

  /** Persist the document, creating the parent directory and locking perms. */
  async writeDocument(doc) {
    await mkdir(join(this.path, '..'), { recursive: true })
    await writeFile(this.path, JSON.stringify(doc, null, 2) + '\n', 'utf8')
    try {
      chmodSync(this.path, 0o600)
    } catch {
      // Non-POSIX filesystems may not support chmod; best effort.
    }
  }

  /**
   * Resolve the effective configuration.
   * @returns {Promise<object>} the resolved config.
   */
  async get() {
    const doc = await this.readDocument()
    const apiKey = doc.apiKey ?? process.env[API_KEY_ENV] ?? undefined
    return {
      apiKey,
      baseUrl: doc.baseUrl ?? DEFAULT_BASE_URL,
      refreshSeconds: doc.refreshSeconds ?? DEFAULT_REFRESH_SECONDS,
      webUsageUrl: doc.webUsageUrl ?? DEFAULT_WEB_USAGE_URL,
      enabled: doc.enabled ?? true,
      announceToAgent: doc.announceToAgent ?? true,
    }
  }

  /**
   * Merge a user patch into the stored document. `apiKey: ''` keeps the
   * stored key; `apiKey: 'CLEAR'` clears it (falling back to the env var).
   * @param {object} patch - the patch to merge.
   */
  async update(patch) {
    const doc = await this.readDocument()
    const next = { ...doc }
    if (patch.apiKey !== undefined) {
      if (patch.apiKey === '') {
        // Empty string = keep what is stored.
      } else if (patch.apiKey === null || patch.apiKey === 'CLEAR') {
        delete next.apiKey
      } else {
        next.apiKey = patch.apiKey
      }
    }
    if (patch.baseUrl !== undefined && patch.baseUrl !== '') {
      next.baseUrl = patch.baseUrl.trim()
    }
    if (patch.refreshSeconds !== undefined) {
      const value = Number(patch.refreshSeconds)
      if (Number.isFinite(value) && value >= 10) next.refreshSeconds = Math.round(value)
    }
    if (patch.webUsageUrl !== undefined) {
      const value = typeof patch.webUsageUrl === 'string' ? patch.webUsageUrl.trim() : ''
      if (value === '') {
        // Empty string clears the configured URL (button hidden again).
        delete next.webUsageUrl
      } else {
        next.webUsageUrl = value
      }
    }
    if (patch.enabled !== undefined) next.enabled = Boolean(patch.enabled)
    if (patch.announceToAgent !== undefined) next.announceToAgent = Boolean(patch.announceToAgent)
    await this.writeDocument(next)
  }

  /**
   * The secret-free projection of the effective config.
   * @returns {Promise<object>} the public config.
   */
  async public() {
    const config = await this.get()
    let apiKeySource = 'none'
    if (config.apiKey !== undefined) {
      apiKeySource = process.env[API_KEY_ENV] === config.apiKey ? 'env' : 'file'
    } else if (process.env[API_KEY_ENV]) {
      apiKeySource = 'env'
    }
    return {
      baseUrl: config.baseUrl,
      refreshSeconds: config.refreshSeconds,
      webUsageUrl: config.webUsageUrl,
      enabled: config.enabled,
      announceToAgent: config.announceToAgent,
      hasApiKey: config.apiKey !== undefined,
      apiKeySource,
    }
  }

  /** Whether the stored document exists on disk. */
  exists() {
    return existsSync(this.path)
  }
}
