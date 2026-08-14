// dsh-opencode-usage host: the /api/dsh-opencode-usage route family.
//
// Every route carries the same loopback-only trust fence the dsh-ssh family
// uses: these endpoints proxy a live API key to a third-party gateway, so a
// LAN-exposed dsh web deployment must not serve them (a leaked key would let
// anyone burn the user's quota).

/** Route base path (shared literal with the browser half). */
export const API_BASE = '/api/dsh-opencode-usage'

/** Route paths the client calls. */
export const API_PATHS = {
  usage: API_BASE + '/usage',
  config: API_BASE + '/config',
}

/** Cap on JSON request bodies (config patches are small). */
const MAX_JSON_BODY_BYTES = 64 * 1024

/** Loopback literal check plus browser same-origin markers (mirrors dsh-ssh). */
function isLoopbackRequest(request) {
  const address = request.socket.remoteAddress
  if (address !== '127.0.0.1' && address !== '::1' && address !== '::ffff:127.0.0.1') return false
  const host = request.headers.host
  if (typeof host !== 'string') return false
  let hostUrl
  try {
    hostUrl = new URL(`http://${host}`)
  } catch {
    return false
  }
  if (hostUrl.hostname !== '127.0.0.1' && hostUrl.hostname !== 'localhost' && hostUrl.hostname !== '[::1]') return false
  if (request.headers['sec-fetch-site'] === 'cross-site') return false
  const origin = request.headers.origin
  if (origin === undefined) return true
  try {
    return new URL(origin).host === hostUrl.host
  } catch {
    return false
  }
}

/** One JSON response. */
function writeJson(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'referrer-policy': 'no-referrer',
    'cache-control': 'no-store',
  })
  res.end(payload)
}

/** Read a JSON request body (undefined when too large or unparseable). */
async function readJsonBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > MAX_JSON_BODY_BYTES) return undefined
    chunks.push(buffer)
  }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    return typeof parsed === 'object' && parsed !== null ? parsed : undefined
  } catch {
    return undefined
  }
}

/**
 * Build every /api/dsh-opencode-usage route.
 * @param {object} deps - { store: UsageConfigStore, fetch: (config) => Promise }.
 * @returns {Array<object>} WebRoute registrations.
 */
export function makeRoutes(deps) {
  const { store, fetch: fetchUsage } = deps

  /** Guard helper: fence + method check. */
  const guard = (req, res, method) => {
    if (!isLoopbackRequest(req)) {
      writeJson(res, 403, { error: 'forbidden: loopback-only' })
      return false
    }
    if (req.method !== method) {
      writeJson(res, 405, { error: `method not allowed: ${req.method}` })
      return false
    }
    return true
  }

  return [
    // ------------------------------------------------------------ usage
    {
      kind: 'exact',
      path: API_PATHS.usage,
      handler: async (req, res) => {
        if (!guard(req, res, 'GET')) return
        const config = await store.get()
        if (!config.enabled) {
          writeJson(res, 200, { ok: false, error: '插件已禁用（enabled=false）' })
          return
        }
        try {
          const parsed = await fetchUsage(config)
          writeJson(res, 200, {
            ok: true,
            data: {
              windows: parsed.windows,
              fetchedAt: parsed.fetchedAt,
              baseUrl: config.baseUrl,
            },
          })
        } catch (error) {
          writeJson(res, 200, {
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          })
        }
      },
    },
    // ----------------------------------------------------------- config
    {
      kind: 'exact',
      path: API_PATHS.config,
      handler: async (req, res) => {
        if (!isLoopbackRequest(req)) {
          writeJson(res, 403, { error: 'forbidden: loopback-only' })
          return
        }
        const method = req.method ?? 'GET'
        if (method === 'GET') {
          writeJson(res, 200, { config: await store.public() })
          return
        }
        if (method === 'POST') {
          const body = await readJsonBody(req)
          if (body === undefined) {
            writeJson(res, 400, { error: 'invalid JSON body' })
            return
          }
          try {
            await store.update(body)
            writeJson(res, 200, { config: await store.public() })
          } catch (error) {
            writeJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
          }
          return
        }
        writeJson(res, 405, { error: `method not allowed: ${method}` })
      },
    },
  ]
}
