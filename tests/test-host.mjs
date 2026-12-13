// Exercise the Host half against a fake ctx and assert the served snapshot shape.
import { apply } from '../plugin/index.js'

const now = Date.now()
// Anchor synthetic events at local noon so a run near midnight cannot drift them
// into an adjacent day; `hour` counts hours before that noon.
const LOCAL_OFFSET = 8 * 3_600_000
const localMidnight = now + LOCAL_OFFSET - ((now + LOCAL_OFFSET) % 86_400_000)
const noon = localMidnight + 12 * 3_600_000 - LOCAL_OFFSET
const at = (daysAgo, hour = 0) => noon - daysAgo * 86_400_000 - hour * 3_600_000

const sessions = [
  {
    header: { id: 'session-live', createdAt: now - 60_000 },
    live: true,
    inheritedEventCount: 0,
    events: [
      { type: 'turn/start', time: at(0, 0), data: { turn: 1 } },
      { type: 'assistant/message', time: at(0, 0), data: usage(1200, 300, 8000, 0, 'deepseek-official', 'deepseek-flash') },
      { type: 'assistant/message', time: at(0, 1), data: usage(400, 90, 4000, 0, 'deepseek-official', 'deepseek-flash') },
      { type: 'assistant/message', time: at(0, 2), data: { message: { source: { provider: 'x', model: 'no-usage' } } } },
      // Account route: a separate endpoint from the key-bound one above.
      { type: 'assistant/message', time: at(0, 3), data: usage(600, 120, 5000, 0, 'deepseek-account', 'deepseek-v4-flash') },
      // Inside the 30-day lookback but outside the 14-day range: must not be counted.
      { type: 'assistant/message', time: at(20, 0), data: usage(90_000, 90_000, 90_000, 0, 'old', 'old-model') },
    ],
  },
  {
    header: { id: 'session-persisted', createdAt: now - 3 * 86_400_000 },
    live: false,
    inheritedEventCount: 0,
    events: [
      { type: 'assistant/message', time: at(3, 0), data: usage(5000, 1000, 0, 200, 'anthropic', 'claude-sonnet') },
      { type: 'assistant/message', time: at(3, 1), data: usage(1000, 200, 0, 0, 'anthropic', 'claude-sonnet') },
    ],
  },
  {
    header: { id: 'session-forked', createdAt: now - 3 * 86_400_000 + 10 },
    live: false,
    inheritedEventCount: 2,
    events: [
      // Inherited from session-persisted: must not be counted again.
      { type: 'assistant/message', time: at(3, 0), data: usage(5000, 1000, 0, 200, 'anthropic', 'claude-sonnet') },
      { type: 'assistant/message', time: at(3, 1), data: usage(1000, 200, 0, 0, 'anthropic', 'claude-sonnet') },
      // Own call.
      { type: 'assistant/message', time: at(2, 5), data: usage(700, 70, 3000, 0, 'deepseek-official', 'deepseek-v4-pro') },
    ],
  },
  {
    header: { id: 'session-old', createdAt: now - 90 * 86_400_000 },
    live: false,
    inheritedEventCount: 0,
    events: [{ type: 'assistant/message', time: at(90, 0), data: usage(999, 999, 999, 0, 'old', 'old') }],
  },
]

const broken = { header: { id: 'session-broken', createdAt: now - 86_400_000 }, live: false }

function usage(inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, provider, model) {
  return {
    usage: { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, totalTokens: inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens },
    message: { source: { kind: 'model', provider, model } },
  }
}

let route
const ctx = {
  effect(fn, _label) { fn(); return () => {} },
  get(name) {
    if (name === 'deepseekAccount') {
      return {
        async getState() { return { status: 'credential-stored', links: { usageUrl: 'https://platform.example/usage', topUpUrl: 'https://platform.example/top_up' }, attempt: null } },
        async getBalance() { return { status: 'ready', value: [{ currency: 'CNY', balance: '42.50' }], bonusWallets: [{ currency: 'CNY', balance: '5.00' }] } },
      }
    }
    return undefined
  },
  webServer: { register(value) { route = value; return () => {} } },
  sessionQuery: {
    async listSessions() { return [...sessions.map(({ header, live }) => ({ header, live, persisted: true })), { header: broken.header, live: false, persisted: true }] },
    async readSession(id) {
      if (id === 'session-broken') throw new Error('replay validation failed')
      const found = sessions.find(session => session.header.id === id)
      return { session: found.header, inheritedEventCount: found.inheritedEventCount, events: found.events }
    },
  },
}

apply(ctx)
if (route === undefined) throw new Error('route was not registered')
if (route.path !== '/plugins/dsh-api-usage/summary') throw new Error(`unexpected path ${route.path}`)

function call(url, method = 'GET') {
  return new Promise((resolve, reject) => {
    const response = {
      status: 0,
      headers: undefined,
      body: undefined,
      writeHead(status, headers) { this.status = status; this.headers = headers },
      end(body) { this.body = body; resolve(this) },
    }
    try {
      const result = route.handler({ method, url, headers: { host: '127.0.0.1:1' } }, response)
      if (result?.catch) result.catch(reject)
    } catch (error) {
      reject(error)
    }
  })
}

const ok = await call('/plugins/dsh-api-usage/summary?days=14&tz=-480&locale=zh')
if (ok.status !== 200) throw new Error(`expected 200, got ${ok.status}`)
const data = JSON.parse(ok.body)

const expected = {
  calls: 6, // 2 account-route + 2 API-route today, 2 persisted API, 1 own fork call
  input: 1200 + 400 + 600 + 5000 + 1000 + 700,
  output: 300 + 90 + 120 + 1000 + 200 + 70,
  cacheRead: 8000 + 4000 + 5000 + 3000,
  cacheWrite: 200,
}
check('totals.calls', data.totals.calls, expected.calls)
check('totals.input', data.totals.input, expected.input)
check('totals.output', data.totals.output, expected.output)
check('totals.cacheRead', data.totals.cacheRead, expected.cacheRead)
check('totals.cacheWrite', data.totals.cacheWrite, expected.cacheWrite)
check('days length', data.days.length, 14)
check('today keys', data.today.key, localDay(now))
check('model count', data.models.length, 4)
check('range excludes older calls', data.totals.tokens, expected.input + expected.output + expected.cacheRead + expected.cacheWrite)
check('channel rows', data.channels.map(channel => channel.id).join(','), 'account,api')
const accountChannel = data.channels[0]
const apiChannel = data.channels[1]
check('account calls', accountChannel.calls, 1)
check('account tokens', accountChannel.tokens, 600 + 120 + 5000)
check('account today', accountChannel.today.tokens, 600 + 120 + 5000)
check('account models', accountChannel.models, 1)
check('api calls', apiChannel.calls, 5)
check('api tokens', apiChannel.tokens, expected.input + expected.output + expected.cacheRead + expected.cacheWrite - 5720)
check('channels sum to totals', accountChannel.tokens + apiChannel.tokens, data.totals.tokens)
check('channel-tagged model', data.models.find(model => model.channel === 'account').model, 'deepseek-v4-flash')
check('top model', data.models[0].model, 'deepseek-flash')
check('sessions retained (all history)', data.sessions.retained, 4)
check('account signedIn', data.account.signedIn, true)
check('account wallet', data.account.wallets[0].balance, '42.50')
check('usage url', data.account.usageUrl, 'https://platform.example/usage')
check('activeDays', data.activeDays, data.days.filter(day => day.calls > 0).length)

// --- money ---------------------------------------------------------------
check('pricing currency', data.pricing.currency, 'CNY')
check('pricing holidays', data.pricing.holidays, 0)
check('pricing peakNow type', typeof data.pricing.peakNow, 'boolean')
const dayCostSum = data.days.reduce((sum, day) => sum + day.cost, 0)
const channelCostSum = data.channels.reduce((sum, channel) => sum + channel.cost, 0)
closeTo('days.cost sums to totals', dayCostSum, data.totals.cost)
closeTo('channels.cost sums to totals', channelCostSum, data.totals.cost)
closeTo('today.cost within totals', data.today.cost, data.days.find(day => day.key === data.today.key).cost)
assert('totals.cost positive', data.totals.cost > 0, String(data.totals.cost))
check('unpriced calls are the anthropic ones', data.totals.unpricedCalls, 2)
const pricedDay = data.days.find(day => day.calls > 0 && day.cost > 0)
closeTo(
  'day channel costs match the day',
  Object.values(pricedDay.channels).reduce((sum, value) => sum + value.cost, 0),
  pricedDay.cost,
)

// --- exact money, isolated from the corpus above --------------------------
const peakTime = beijingAt(3, 10, 0)
const offTime = beijingAt(4, 22, 0)
const pricingSessions = [
  {
    header: { id: 's-peak', createdAt: peakTime - 60_000 },
    live: false,
    inheritedEventCount: 0,
    events: [
      { type: 'step/start', time: peakTime - 5_000, data: { turn: 1, step: 1 } },
      { type: 'assistant/message', time: peakTime, data: usage(1_000_000, 0, 0, 0, 'deepseek-official', 'deepseek-flash') },
      // Retired alias `deepseek-v4-flash` still bills at the flash rate.
      { type: 'step/start', time: peakTime - 2_000, data: { turn: 1, step: 2 } },
      { type: 'assistant/message', time: peakTime, data: usage(1_000_000, 0, 0, 0, 'deepseek-official', 'deepseek-v4-flash') },
    ],
  },
  {
    header: { id: 's-off', createdAt: offTime - 60_000 },
    live: false,
    inheritedEventCount: 0,
    events: [
      { type: 'step/start', time: offTime - 5_000, data: { turn: 1, step: 1 } },
      // One million uncached input at the off-peak miss rate of 1 元.
      { type: 'assistant/message', time: offTime, data: usage(1_000_000, 0, 0, 0, 'deepseek-official', 'deepseek-flash') },
      { type: 'step/start', time: offTime - 2_000, data: { turn: 1, step: 2 } },
      // One million cache hits at the off-peak hit rate of 0.02 元.
      { type: 'assistant/message', time: offTime, data: usage(0, 0, 1_000_000, 0, 'deepseek-official', 'deepseek-flash') },
    ],
  },
  {
    header: { id: 's-unpriced', createdAt: offTime - 120_000 },
    live: false,
    inheritedEventCount: 0,
    events: [
      { type: 'step/start', time: offTime - 3_000, data: { turn: 1, step: 1 } },
      { type: 'assistant/message', time: offTime, data: usage(1_000_000, 0, 0, 0, 'anthropic', 'claude-sonnet') },
    ],
  },
]
const pricedCall = install(pricingSessions)
const priced = JSON.parse((await pricedCall('/plugins/dsh-api-usage/summary?days=14&tz=-480&locale=zh')).body)
const peakDay = priced.days.find(day => day.key === localDay(peakTime))
const offDay = priced.days.find(day => day.key === localDay(offTime))
closeTo('peak day: 2 x 1M uncached input at 2 元', peakDay.cost, 4)
closeTo('off-peak day: 1M input 1 元 + 1M cache hit 0.02 元', offDay.cost, 1.02)
closeTo('priced totals', priced.totals.cost, 5.02)
check('unpriced call counted', priced.totals.unpricedCalls, 1)
check('unpriced tokens counted', priced.totals.unpricedTokens, 1_000_000)
check('flash alias priced', priced.models.some(model => model.model === 'deepseek-v4-flash' && model.cost > 0), true)

// --- all-time total -------------------------------------------------------
// Two calls sit outside the 14-day chart: the 20-day-old unpriced call in the
// live session and the 90-day-old session's only call.
check('lifetime calls include the out-of-window calls', data.lifetime.calls, expected.calls + 2)
check('lifetime tokens', data.lifetime.tokens, data.totals.tokens + 90_000 * 3 + 999 * 3)
closeTo('lifetime cost (the old call is unpriced)', data.lifetime.cost, data.totals.cost)
check('lifetime unpriced calls', data.lifetime.unpricedCalls, 4)
check('lifetime since', data.lifetime.since, localDay(at(90, 0)))
check('lifetime sessions', data.lifetime.sessions, 4)
check('lifetime not truncated', data.lifetime.truncated, false)
check('window still excludes the old call', data.totals.calls, expected.calls)
check(
  'channel lifetime adds up',
  data.channels.reduce((sum, channel) => sum + channel.lifetime.cost, 0).toFixed(6),
  data.lifetime.cost.toFixed(6),
)

const head = await call('/plugins/dsh-api-usage/summary', 'HEAD')
check('HEAD status', head.status, 200)
check('HEAD empty body', head.body, undefined)

const post = await call('/plugins/dsh-api-usage/summary', 'POST')
check('POST status', post.status, 405)

const crossOrigin = await new Promise((resolve) => {
  const response = {
    status: 0,
    writeHead(status) { this.status = status },
    end() { resolve(this) },
  }
  route.handler({ method: 'GET', url: '/plugins/dsh-api-usage/summary', headers: { host: '127.0.0.1:1', origin: 'https://evil.example' } }, response)
})

void crossOrigin
check('cross-origin status', crossOrigin.status, 403)

// A second read must reuse the fold for the persisted sessions (no readSession call).
let reads = 0
const originalRead = ctx.sessionQuery.readSession
ctx.sessionQuery.readSession = async (id) => { reads += 1; return originalRead(id) }
await call('/plugins/dsh-api-usage/summary?days=14&tz=-480&locale=zh&refresh=1')
// Only the session that failed last time is retried; folded sessions stay cached.
check('sessions re-read within TTL', reads, 1)
await new Promise(resolve => setTimeout(resolve, 25))
ctx.sessionQuery.readSession = originalRead

const brokenSummary = JSON.parse((await call('/plugins/dsh-api-usage/summary?days=14&tz=-480&locale=zh')).body)
check('failed session reported', brokenSummary.sessions.failed, 1)
check('failed session detail', brokenSummary.sessions.failures[0].session, 'session-broken')
check('totals ignore the failing session', brokenSummary.totals.calls, expected.calls)

console.log('HOST OK')

function check(label, actual, want) {
  const left = JSON.stringify(actual)
  const right = JSON.stringify(want)
  if (left !== right) throw new Error(`${label}: expected ${right}, got ${left}`)
  console.log(`ok ${label} = ${right}`)
}

function closeTo(label, actual, want, epsilon = 1e-9) {
  if (Math.abs(actual - want) > epsilon) throw new Error(`${label}: expected ${want}, got ${actual}`)
  console.log(`ok ${label} = ${actual}`)
}

function assert(label, condition, detail) {
  if (!condition) throw new Error(`${label}${detail === undefined ? '' : `: ${detail}`}`)
  console.log(`ok ${label}${detail === undefined ? '' : ` = ${detail}`}`)
}

/** Register a second, isolated Host instance over `fixture` and return a caller. */
function install(fixture) {
  let installed
  apply({
    effect(fn) { fn(); return () => {} },
    get() { return undefined },
    webServer: { register(value) { installed = value; return () => {} } },
    sessionQuery: {
      async listSessions() { return fixture.map(({ header, live }) => ({ header, live, persisted: true })) },
      async readSession(id) {
        const found = fixture.find(session => session.header.id === id)
        return { session: found.header, inheritedEventCount: 0, events: found.events }
      },
    },
  })
  return url => new Promise((resolve) => {
    const response = { writeHead(status) { this.status = status }, end(body) { this.body = body; resolve(this) } }
    installed.handler({ method: 'GET', url, headers: { host: '127.0.0.1:1' } }, response)
  })
}

/** The most recent past instant on a Beijing weekday (`0` Sunday) at a local time. */
function beijingAt(weekday, hour, minute) {
  const dayMs = 86_400_000
  for (let back = 0; back < 8; back += 1) {
    const localMidnight = Math.floor((now + LOCAL_OFFSET) / dayMs) * dayMs - LOCAL_OFFSET - back * dayMs
    const time = localMidnight + (hour * 60 + minute) * 60_000
    if (new Date(time + LOCAL_OFFSET).getUTCDay() === weekday && time <= now) return time
  }
  throw new Error(`no past ${weekday} ${hour}:${minute} in Beijing time`)
}

function localDay(ms) {
  const shifted = new Date(ms + 8 * 3_600_000)
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}-${String(shifted.getUTCDate()).padStart(2, '0')}`
}
