/**
 * Host half of the API usage panel.
 *
 * Folds `assistant/message` usage records out of the session corpus and serves
 * one aggregate snapshot as same-origin JSON at `/plugins/dsh-api-usage/summary`.
 * The Client half renders it; nothing here touches the model surface.
 */

import { readFileSync } from 'node:fs'

/** Exact route the Client half reads. */
const ROUTE_PATH = '/plugins/dsh-api-usage/summary'
const DAY_MS = 86_400_000
/** Persisted sessions are immutable, so only live ones are re-read this often. */
const LIVE_TTL_MS = 20_000
/** One snapshot is reused for this long unless the caller forces a refresh. */
const SNAPSHOT_TTL_MS = 15_000
const DEFAULT_RANGE_DAYS = 14
const MAX_RANGE_DAYS = 60
const DEFAULT_LOOKBACK_DAYS = 30
/** The all-time total reads the whole corpus; this bounds a very large one. */
const MAX_SESSIONS = 500
/** Session logs read at once; the corpus can be large and reads are IO-bound. */
const READ_CONCURRENCY = 4
const MAX_MODELS = 6
const ACCOUNT_TIMEOUT_MS = 4_000
/**
 * Provider route served by the signed-in account; every other route is a
 * key-bound endpoint (the shipped API-key route is `deepseek-official`).
 */
const ACCOUNT_PROVIDER = 'deepseek-account'
const CHANNELS = ['account', 'api']

/**
 * Official DeepSeek list prices in 元 per million tokens, `[peak, offPeak]`.
 * Off-peak is half of peak by policy, so the pair is written explicitly rather
 * than derived. A route bound to a reseller endpoint does not use these prices;
 * `prices.json` in this package overrides them.
 */
const DEFAULT_PRICES = {
  'deepseek-flash': {
    hit: [0.04, 0.02],
    miss: [2, 1],
    out: [8, 4],
  },
  'deepseek-v4-pro': {
    hit: [0.30, 0.15],
    miss: [9, 4.5],
    out: [27, 13.5],
  },
}

/** Retired aliases the provider still bills at the current model's price. */
const LEGACY_MODELS = {
  'deepseek-v4-flash': 'deepseek-flash',
  'deepseek-v4-flash-vision-exp': 'deepseek-flash',
}

/** Published price page this table was read from. */
const PRICE_SOURCE = {
  url: 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing',
  checkedAt: '2026-12-13',
}

/** Beijing time is UTC+8 with no daylight saving, so a fixed offset is exact. */
const BEIJING_OFFSET_MS = 8 * 60 * 60_000
/** Peak windows in Beijing local minutes: 09:00–12:00 and 14:00–18:00. */
const PEAK_WINDOWS = [[540, 720], [840, 1080]]

/** Services this bundle cannot work without; the row stays inactive without them. */
export const inject = ['webServer', 'sessionQuery']

export function apply(ctx) {
  /** sessionId -> fold of that session's own API calls. */
  const folds = new Map()
  /** Last served snapshot, keyed by the request shape that produced it. */
  let snapshot
  /** Shared in-flight computation so concurrent opens parse the corpus once. */
  let inFlight

  // Read once at activation: prices and the holiday calendar change rarely, and
  // a reload of the plugin row is the documented way to pick up an edit.
  const pricing = loadPricing()

  const serve = async (request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { allow: 'GET, HEAD', 'content-type': 'application/json; charset=utf-8' })
      response.end(JSON.stringify({ error: 'method-not-allowed' }))
      return
    }
    if (!isSameOrigin(request)) {
      response.writeHead(403, { 'content-type': 'application/json; charset=utf-8' })
      response.end(JSON.stringify({ error: 'origin-rejected' }))
      return
    }

    const url = new URL(request.url ?? '/', 'http://dsh.local')
    const rangeDays = clampInt(url.searchParams.get('days'), DEFAULT_RANGE_DAYS, 1, MAX_RANGE_DAYS)
    const tzOffsetMinutes = clampInt(url.searchParams.get('tz'), 0, -840, 840)
    const locale = (url.searchParams.get('locale') ?? 'en-US').slice(0, 24)
    const force = url.searchParams.get('refresh') === '1'
    const key = `${rangeDays}:${tzOffsetMinutes}:${locale}`

    try {
      if (!force && snapshot !== undefined && snapshot.key === key && Date.now() - snapshot.at < SNAPSHOT_TTL_MS) {
        respond(response, request, snapshot.value)
        return
      }
      if (inFlight === undefined || inFlight.key !== key) {
        inFlight = { key, promise: buildSnapshot(ctx, folds, { rangeDays, tzOffsetMinutes, locale, pricing }) }
        inFlight.promise.finally(() => { if (inFlight?.key === key) inFlight = undefined }).catch(() => {})
      }
      const value = await inFlight.promise
      snapshot = { key, at: Date.now(), value }
      respond(response, request, value)
    } catch (error) {
      response.writeHead(500, { 'content-type': 'application/json; charset=utf-8' })
      response.end(JSON.stringify({ error: 'summary-failed', message: String(error?.message ?? error) }))
    }
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: ROUTE_PATH,
    // The page is authenticated; the older default let this route answer an
    // anonymous caller, which this version no longer does.
    auth: 'required',
    handler: (request, response) => { void serve(request, response) },
  }), 'dsh-api-usage: summary route')
}

/** Write one JSON body, honouring HEAD. */
function respond(response, request, value) {
  const body = JSON.stringify(value)
  response.writeHead(200, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': String(Buffer.byteLength(body)),
  })
  response.end(request.method === 'HEAD' ? undefined : body)
}

/** Reject a request a foreign page initiated; a browser page or a local tool passes. */
function isSameOrigin(request) {
  const origin = request.headers.origin
  if (origin === undefined) return true
  try {
    return new URL(origin).host === request.headers.host
  } catch {
    return false
  }
}

/** Fold the corpus into the one snapshot the panel renders. */
async function buildSnapshot(ctx, folds, { rangeDays, tzOffsetMinutes, locale, pricing }) {
  const now = Date.now()
  const lookbackDays = Math.max(DEFAULT_LOOKBACK_DAYS, rangeDays)
  // Every reported figure is measured inside this window, so the chart, the
  // call count, the model split and the cache rate always describe one range.
  const dayFloor = now - rangeDays * DAY_MS
  const failures = []

  let records = []
  try {
    records = await ctx.sessionQuery.listSessions()
  } catch (error) {
    failures.push({ session: 'corpus', message: String(error?.message ?? error) })
  }

  // Every session is read: the window costs are filtered during aggregation,
  // while the all-time total needs the whole corpus. Newest first, so a corpus
  // larger than the cap keeps the most recent history.
  const targets = records.slice(0, MAX_SESSIONS)
  const truncated = records.length > targets.length

  await mapLimit(targets, READ_CONCURRENCY, async (record) => {
    const id = record.header.id
    const known = folds.get(id)
    // A persisted session never changes again; a live one is re-read on its TTL.
    if (known !== undefined && (record.live === false || now - known.at < LIVE_TTL_MS)) return
    try {
      const snapshot = await ctx.sessionQuery.readSession(id)
      // A fork copies its source events; those calls belong to the source session.
      const own = (snapshot.events ?? []).slice(Number(snapshot.inheritedEventCount ?? 0))
      folds.set(id, { at: Date.now(), live: record.live !== false, calls: foldCalls(own, pricing) })
    } catch (error) {
      // A live session mid-commit can refuse a replay; keep the previous fold.
      if (known === undefined) failures.push({ session: id, message: String(error?.message ?? error) })
    }
  })

  // Keep the fold map to sessions the corpus still lists; deleted ones go away.
  const present = new Set(records.map(record => record.header.id))
  for (const id of folds.keys()) if (!present.has(id)) folds.delete(id)

  const days = new Map()
  const dayChannels = new Map()
  const models = new Map()
  const lifetime = bucket()
  let earliest = null
  const todayKey = dayKey(now, tzOffsetMinutes)

  for (const fold of folds.values()) {
    for (const call of fold.calls) {
      accumulate(lifetime, call)
      if (earliest === null || call.time < earliest) earliest = call.time
      if (call.time < dayFloor) continue
      const key = dayKey(call.time, tzOffsetMinutes)
      const day = days.get(key) ?? bucket()
      accumulate(day, call)
      days.set(key, day)
      const byChannel = dayChannels.get(key) ?? new Map()
      const channelDay = byChannel.get(call.channel) ?? bucket()
      accumulate(channelDay, call)
      byChannel.set(call.channel, channelDay)
      dayChannels.set(key, byChannel)
      const modelKey = `${call.channel}\u0000${call.provider}\u0000${call.model}`
      const model = models.get(modelKey)
      if (model === undefined) {
        const fresh = { provider: call.provider, model: call.model, channel: call.channel, ...bucket() }
        accumulate(fresh, call)
        models.set(modelKey, fresh)
      } else {
        accumulate(model, call)
      }
    }
  }

  const series = []
  for (let offset = rangeDays - 1; offset >= 0; offset -= 1) {
    const key = dayKey(now - offset * DAY_MS, tzOffsetMinutes)
    const byChannel = dayChannels.get(key)
    const channels = {}
    if (byChannel !== undefined) {
      for (const [id, value] of byChannel) channels[id] = { cost: value.cost, tokens: value.tokens, calls: value.calls }
    }
    series.push({ key, label: key.slice(5), ...(days.get(key) ?? bucket()), channels })
  }

  const totals = bucket()
  for (const day of series) mergeBucket(totals, day)
  const window7 = bucket()
  for (const day of series.slice(-7)) mergeBucket(window7, day)
  // One row per channel, always present: a channel with no calls must read as
  // zero instead of disappearing, because the account route and a key-bound
  // endpoint are separate interfaces in this profile.
  const channelRows = CHANNELS.map((id) => {
    const total = bucket()
    const today = bucket()
    const week = bucket()
    const allTime = bucket()
    for (const day of series) {
      const value = dayChannels.get(day.key)?.get(id)
      if (value === undefined) continue
      mergeBucket(total, value)
      if (day.key === todayKey) mergeBucket(today, value)
    }
    for (const day of series.slice(-7)) {
      const value = dayChannels.get(day.key)?.get(id)
      if (value !== undefined) mergeBucket(week, value)
    }
    for (const fold of folds.values()) {
      for (const call of fold.calls) if (call.channel === id) accumulate(allTime, call)
    }
    return {
      id,
      ...total,
      today,
      week,
      lifetime: allTime,
      models: [...models.values()].filter(model => model.channel === id).length,
    }
  })

  const account = await readAccount(ctx, tzOffsetMinutes, locale)

  return {
    generatedAt: now,
    timezoneOffsetMinutes: tzOffsetMinutes,
    rangeDays,
    lookbackDays,
    today: { key: todayKey, ...(days.get(todayKey) ?? bucket()) },
    window7,
    totals,
    lifetime: {
      ...lifetime,
      since: earliest === null ? null : dayKey(earliest, tzOffsetMinutes),
      sessions: folds.size,
      truncated,
    },
    days: series,
    channels: channelRows,
    models: [...models.values()].sort((a, b) => b.tokens - a.tokens).slice(0, MAX_MODELS),
    pricing: {
      currency: 'CNY',
      unit: 'per 1M tokens',
      url: pricing.url,
      checkedAt: pricing.checkedAt,
      overridden: pricing.overridden,
      holidays: pricing.holidays.size,
      peakNow: isPeak(now, pricing.holidays),
      peerWindow: PEAK_WINDOWS.map(([from, to]) => `${clockMinutes(from)}-${clockMinutes(to)}`),
    },
    sessions: {
      scanned: targets.length,
      retained: folds.size,
      failed: failures.length,
      failures: failures.slice(0, 3),
    },
    activeDays: series.filter(day => day.calls > 0).length,
    account,
  }
}

/** Run `worker` over `items` with at most `limit` in flight, preserving order. */
async function mapLimit(items, limit, worker) {
  let next = 0
  const runners = []
  const size = Math.min(limit, items.length)
  for (let index = 0; index < size; index += 1) {
    runners.push((async () => {
      for (;;) {
        const current = next
        next += 1
        if (current >= items.length) return
        await worker(items[current])
      }
    })())
  }
  await Promise.all(runners)
}

/**
 * Keep the per-call usage of `assistant/message` events, priced.
 *
 * `billedAt` is the request that opened the step rather than the moment the
 * answer finished: the platform bills a call by when it received the request,
 * and a long generation must not drift across a peak/off-peak boundary.
 */
function foldCalls(events, pricing) {
  const calls = []
  let requestTime = 0
  for (const event of events) {
    if (event === undefined || event === null) continue
    if (event.type === 'request/header' || event.type === 'step/start') {
      const time = event.time ?? 0
      if (time > requestTime) requestTime = time
      continue
    }
    if (event.type !== 'assistant/message') continue
    const usage = event.data?.usage
    if (usage === undefined || usage === null) continue
    const source = event.data?.message?.source
    const provider = typeof source?.provider === 'string' ? source.provider : 'unknown'
    const model = typeof source?.model === 'string' ? source.model : 'unknown'
    const messageTime = event.time ?? 0
    const call = {
      time: messageTime,
      billedAt: requestTime > 0 && requestTime <= messageTime ? requestTime : messageTime,
      input: num(usage.inputTokens),
      output: num(usage.outputTokens),
      cacheRead: num(usage.cacheReadTokens),
      cacheWrite: num(usage.cacheWriteTokens),
      provider,
      model,
      channel: provider === ACCOUNT_PROVIDER ? 'account' : 'api',
    }
    call.tokens = call.input + call.output + call.cacheRead + call.cacheWrite
    call.cost = callCost(call, pricing)
    calls.push(call)
  }
  return calls
}

/** Read the optional local price override; the defaults are the official rates. */
function loadPricing() {
  const pricing = {
    url: PRICE_SOURCE.url,
    checkedAt: PRICE_SOURCE.checkedAt,
    overridden: false,
    prices: { ...DEFAULT_PRICES },
    holidays: new Set(),
  }
  try {
    const file = new URL('./prices.json', import.meta.url)
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    if (Array.isArray(parsed.holidays)) {
      for (const day of parsed.holidays) if (typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)) pricing.holidays.add(day)
    }
    if (parsed.prices !== null && typeof parsed.prices === 'object') {
      for (const [model, price] of Object.entries(parsed.prices)) {
        if (price === null || typeof price !== 'object') continue
        const pairs = ['hit', 'miss', 'out'].filter(key => Array.isArray(price[key]) && price[key].length === 2)
        if (pairs.length !== 3) continue
        pricing.prices[model] = { hit: price.hit, miss: price.miss, out: price.out }
      }
    }
    if (typeof parsed.checkedAt === 'string') pricing.checkedAt = parsed.checkedAt
    if (typeof parsed.url === 'string') pricing.url = parsed.url
    pricing.overridden = true
  } catch {
    // No override file: the published table stands on its own.
  }
  return pricing
}

/** Price one call in 元, or null when this model has no published rate here. */
function callCost(call, pricing) {
  const canonical = LEGACY_MODELS[call.model] ?? call.model
  const price = pricing.prices[canonical]
  if (price === undefined) return null
  const index = isPeak(call.billedAt, pricing.holidays) ? 0 : 1
  // Cache writes are billed as cache-miss input: DeepSeek charges only for
  // cache hits and misses, and a written cache is a miss on the way in.
  return (
    call.input * price.miss[index]
    + call.cacheWrite * price.miss[index]
    + call.cacheRead * price.hit[index]
    + call.output * price.out[index]
  ) / 1_000_000
}

/** Whether a Beijing-local instant falls in a weekday peak window. */
function isPeak(time, holidays) {
  const local = new Date(time + BEIJING_OFFSET_MS)
  if (local.getUTCDay() === 0 || local.getUTCDay() === 6) return false
  const day = `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}`
  if (holidays.has(day)) return false
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes()
  return PEAK_WINDOWS.some(([from, to]) => minutes >= from && minutes < to)
}

/** `540` → `09:00`, for the price basis the panel prints. */
function clockMinutes(minutes) {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`
}

/** Read the account wallet, tolerating a signed-out or offline account. */
async function readAccount(ctx, tzOffsetMinutes, locale) {
  const account = ctx.get('deepseekAccount')
  if (account === undefined) return null
  const metadata = {
    version: '1.0.0',
    locale,
    timezoneOffsetSeconds: -tzOffsetMinutes * 60,
  }
  try {
    const state = await withTimeout(account.getState(), ACCOUNT_TIMEOUT_MS)
    const balance = await withTimeout(account.getBalance(metadata), ACCOUNT_TIMEOUT_MS)
    const ready = balance?.status === 'ready'
    return {
      signedIn: state?.status === 'credential-stored',
      usageUrl: state?.links?.usageUrl ?? null,
      wallets: ready && Array.isArray(balance.value)
        ? balance.value.map(wallet => ({ currency: wallet.currency, balance: wallet.balance }))
        : null,
      bonusWallets: ready && Array.isArray(balance.bonusWallets)
        ? balance.bonusWallets.map(wallet => ({ currency: wallet.currency, balance: wallet.balance }))
        : null,
    }
  } catch {
    return null
  }
}

/** Settle `promise` no later than `ms`, resolving undefined on timeout. */
function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise(resolve => { setTimeout(() => resolve(undefined), ms).unref?.() }),
  ])
}

/** Resolve a local day key (`YYYY-MM-DD`) for the caller's UTC offset. */
function dayKey(time, tzOffsetMinutes) {
  const shifted = new Date(time - tzOffsetMinutes * 60_000)
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`
}

function pad(value) {
  return String(value).padStart(2, '0')
}

function num(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function bucket() {
  return {
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
    calls: 0,
    tokens: 0,
    cost: 0,
    unpricedCalls: 0,
    unpricedTokens: 0,
  }
}

function accumulate(target, call) {
  target.input += call.input
  target.output += call.output
  target.cacheRead += call.cacheRead
  target.cacheWrite += call.cacheWrite
  target.calls += 1
  target.tokens += call.tokens
  if (call.cost === null) {
    target.unpricedCalls += 1
    target.unpricedTokens += call.tokens
  } else {
    target.cost += call.cost
  }
}

/** Add one already-aggregated bucket into another. */
function mergeBucket(target, source) {
  target.input += source.input
  target.output += source.output
  target.cacheRead += source.cacheRead
  target.cacheWrite += source.cacheWrite
  target.calls += source.calls
  target.tokens += source.tokens
  target.cost += source.cost
  target.unpricedCalls += source.unpricedCalls
  target.unpricedTokens += source.unpricedTokens
}

function clampInt(raw, fallback, min, max) {
  const value = Number.parseInt(String(raw ?? ''), 10)
  if (!Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, value))
}
