// Route-layer integration test: exercise makeRoutes handlers with mock
// req/res objects (loopback fence, method guards, JSON bodies, upstream
// errors) without a live dsh runtime.

import { makeRoutes, API_PATHS } from '../lib/routes.mjs'

let failed = 0
function assert(name, cond, detail = '') {
  if (cond) console.log(`ok   ${name}`)
  else { failed++; console.error(`FAIL ${name} ${detail}`) }
}

/** Minimal mock store. */
function mockStore(overrides = {}) {
  const state = { apiKey: 'sk-test', baseUrl: 'https://opencode.ai/zen/go', refreshSeconds: 300, enabled: true, announceToAgent: true, ...overrides }
  return {
    async get() { return { ...state } },
    async public() {
      return {
        baseUrl: state.baseUrl,
        refreshSeconds: state.refreshSeconds,
        enabled: state.enabled,
        announceToAgent: state.announceToAgent,
        hasApiKey: Boolean(state.apiKey),
        apiKeySource: state.apiKey === 'sk-test' ? 'file' : 'none',
      }
    },
    async update(patch) { Object.assign(state, patch); return state },
  }
}

/** Mock upstream fetch. */
function mockFetch(result) {
  return async () => {
    if (result instanceof Error) throw result
    return result
  }
}

const SAMPLE_USAGE = {
  windows: [
    { key: 'rolling', label: '滚动用量', status: 'ok', percent: 0, resetsInSeconds: 12000 },
    { key: 'weekly', label: '每周用量', status: 'ok', percent: 0, resetsInSeconds: 205200 },
    { key: 'monthly', label: '每月用量', status: 'ok', percent: 0, resetsInSeconds: 2671200 },
  ],
  fetchedAt: 1750000000000,
}

/** Build a mock IncomingMessage. */
function mockReq({ method = 'GET', url = '/', remoteAddress = '127.0.0.1', host = '127.0.0.1:3080', origin, secFetchSite, body }) {
  const req = {
    method,
    url,
    socket: { remoteAddress },
    headers: { host, ...(origin ? { origin } : {}), ...(secFetchSite ? { 'sec-fetch-site': secFetchSite } : {}) },
  }
  if (body !== undefined) {
    const buffer = Buffer.from(JSON.stringify(body))
    req[Symbol.asyncIterator] = async function* () {
      yield buffer
    }
  } else {
    req[Symbol.asyncIterator] = async function* () { /* empty body */ }
  }
  return req
}

/** Build a mock ServerResponse capturing the status and JSON body. */
function mockRes() {
  const captured = { status: null, body: null, headers: null }
  const res = {
    writeHead(status, headers) {
      captured.status = status
      captured.headers = headers
    },
    end(payload) {
      captured.body = payload === undefined ? '' : JSON.parse(payload)
    },
  }
  return { res, captured }
}

async function call(routes, path, req) {
  const route = routes.find((r) => r.kind === 'exact' && r.path === path)
  if (!route) throw new Error(`no route for ${path}`)
  const { res, captured } = mockRes()
  await route.handler(req, res)
  return captured
}

// ---------------------------------------------------------------- usage
const routesOk = makeRoutes({ store: mockStore(), fetch: mockFetch(SAMPLE_USAGE) })

{
  const c = await call(routesOk, API_PATHS.usage, mockReq({ url: API_PATHS.usage }))
  assert('GET /usage 200', c.status === 200)
  assert('GET /usage ok:true', c.body.ok === true)
  assert('GET /usage windows', c.body.data.windows.length === 3 && c.body.data.windows[0].key === 'rolling')
}

{
  const c = await call(routesOk, API_PATHS.usage, mockReq({ url: API_PATHS.usage, remoteAddress: '192.168.1.5' }))
  assert('GET /usage non-loopback 403', c.status === 403 && c.body.error === 'forbidden: loopback-only')
}

{
  const c = await call(routesOk, API_PATHS.usage, mockReq({ url: API_PATHS.usage, method: 'POST' }))
  assert('GET /usage wrong method 405', c.status === 405)
}

{
  const routesErr = makeRoutes({ store: mockStore(), fetch: mockFetch(new Error('未配置 OpenCode Go API key')) })
  const c = await call(routesErr, API_PATHS.usage, mockReq({ url: API_PATHS.usage }))
  assert('upstream error -> ok:false + message', c.status === 200 && c.body.ok === false && c.body.error.includes('未配置'))
}

{
  const routesDisabled = makeRoutes({ store: mockStore({ enabled: false }), fetch: mockFetch(SAMPLE_USAGE) })
  const c = await call(routesDisabled, API_PATHS.usage, mockReq({ url: API_PATHS.usage }))
  assert('disabled plugin -> ok:false', c.status === 200 && c.body.ok === false && c.body.error.includes('禁用'))
}

// --------------------------------------------------------------- config
{
  const c = await call(routesOk, API_PATHS.config, mockReq({ url: API_PATHS.config }))
  assert('GET /config 200', c.status === 200)
  assert('GET /config redacted', c.body.config.hasApiKey === true && !('apiKey' in c.body.config))
}

{
  const store = mockStore()
  const routes = makeRoutes({ store, fetch: mockFetch(SAMPLE_USAGE) })
  const c = await call(routes, API_PATHS.config, mockReq({
    url: API_PATHS.config,
    method: 'POST',
    body: { apiKey: 'sk-new', baseUrl: 'https://opencode.ai/zen/go/', refreshSeconds: 60 },
  }))
  const state = await store.get()
  assert('POST /config 200', c.status === 200)
  assert('POST /config persisted', state.apiKey === 'sk-new' && state.refreshSeconds === 60)
}

{
  const c = await call(routesOk, API_PATHS.config, mockReq({ url: API_PATHS.config, method: 'POST', body: 'not-json' }))
  assert('POST /config invalid json 400', c.status === 400)
}

console.log(failed === 0 ? '\nALL PASS' : `\n${failed} FAILED`)
process.exit(failed === 0 ? 0 : 1)
