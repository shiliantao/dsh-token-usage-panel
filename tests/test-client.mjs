// Render the Client half against a fake React + module loader to catch render-time defects.
import { readFileSync } from 'node:fs'

const SOURCE = readFileSync(new URL('../plugin/client.js', import.meta.url), 'utf8')
// Take the real dictionary from the module under test so the fixture cannot drift.
const ZH_BLOCK = /const ZH = (\{[\s\S]*?\n {4}\})/.exec(SOURCE)
if (ZH_BLOCK === null) throw new Error('could not read the ZH dictionary from client.js')
const DICTIONARY = new Function(`return (${ZH_BLOCK[1]})`)()

let cursor = 0
const stateSlots = []
const refSlots = []
const effectSlots = []
const callbackSlots = []
let pending = false

function depsChanged(previous, next) {
  if (previous === undefined || next === undefined) return true
  if (previous.length !== next.length) return true
  return previous.some((value, index) => !Object.is(value, next[index]))
}

const React = {
  createElement(type, props, ...children) {
    return { type, props: props ?? {}, children: children.flat() }
  },
  useState(initial) {
    const index = cursor++
    if (!(index in stateSlots)) stateSlots[index] = typeof initial === 'function' ? initial() : initial
    return [stateSlots[index], (next) => {
      const value = typeof next === 'function' ? next(stateSlots[index]) : next
      if (!Object.is(value, stateSlots[index])) {
        stateSlots[index] = value
        pending = true
      }
    }]
  },
  useRef(initial) {
    const index = cursor++
    if (!(index in refSlots)) refSlots[index] = { current: initial }
    return refSlots[index]
  },
  useEffect(fn, deps) {
    const index = cursor++
    const slot = effectSlots[index]
    if (slot === undefined || depsChanged(slot.deps, deps)) effectSlots[index] = { fn, deps, ran: false }
  },
  useCallback(fn, deps) {
    const index = cursor++
    const slot = callbackSlots[index]
    if (slot === undefined) {
      callbackSlots[index] = { fn, deps }
      return fn
    }
    if (!depsChanged(slot.deps, deps)) return slot.fn
    slot.fn = fn
    slot.deps = deps
    return fn
  },
}

let plugin
globalThis.window = Object.assign(globalThis, {
  innerWidth: 1280,
  innerHeight: 800,
  setInterval: () => 0,
  clearInterval: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
})
window.__ModuleLoader__ = { load(definition) { plugin = definition.factory(require) } }

function require(name) {
  if (name === 'react') return React
  throw new Error(`unexpected client import: ${name}`)
}

globalThis.document = {
  baseURI: 'http://127.0.0.1:61060/',
  addEventListener: () => {},
  removeEventListener: () => {},
}

const requested = []
globalThis.fetch = async (url) => {
  requested.push(String(url))
  return { ok: true, status: 200, async json() { return snapshot() } }
}

new Function('window', 'document', 'require', 'fetch', SOURCE)(
  window,
  globalThis.document,
  require,
  (...args) => globalThis.fetch(...args),
)

if (plugin === undefined) throw new Error('module loader never received a plugin')

const registrations = []
plugin.apply({
  effect(fn) { return fn() },
  locale: {
    register() { return () => {} },
    getSnapshot() { return { active: 'zh' } },
    subscribe() { return () => {} },
  },
  slots: {
    inject(owner, factory) { factory() },
    register(options, component) { registrations.push({ options, component }); return () => {} },
  },
})

if (registrations.length !== 1) throw new Error(`expected one registration, got ${registrations.length}`)
const [{ options, component }] = registrations
assert('slot name', options.name === 'sidebar.footer.action', options.name)
assert('locale namespace', options.locale === 'api-usage', options.locale)
assert('component exported', typeof component === 'function')

const t = (key, params) => {
  const template = DICTIONARY[key] ?? key
  return params === undefined ? template : template.replace(/\{(\w+)\}/g, (_, name) => params[name] ?? `{${name}}`)
}

async function settle(props, passes = 8) {
  let tree
  for (let pass = 0; pass < passes; pass += 1) {
    cursor = 0
    pending = false
    tree = component(props)
    for (let index = 0; index < effectSlots.length; index += 1) {
      const slot = effectSlots[index]
      if (slot === undefined || slot.ran === true) continue
      slot.ran = true
      const cleanup = slot.fn()
      if (typeof cleanup === 'function') slot.cleanup = cleanup
    }
    await new Promise(resolve => setTimeout(resolve, 0))
    if (!pending) return tree
  }
  return tree
}

function walk(node, visit) {
  if (node === null || node === undefined || typeof node !== 'object') return
  if (Array.isArray(node)) { for (const child of node) walk(child, visit); return }
  if (typeof node.type === 'function') {
    if (node.type.name === 'UsageAction') return
    walk(node.type(node.props), visit)
    return
  }
  visit(node)
  for (const child of node.children ?? []) walk(child, visit)
}

function textOf(node) {
  const parts = []
  walk(node, (element) => {
    if (element.type === 'style') return
    for (const child of element.children ?? []) {
      if (typeof child === 'string' || typeof child === 'number') parts.push(String(child))
    }
  })
  return parts.join(' ')
}

const closed = await settle({ wide: true, t })
const buttons = []
walk(closed, (element) => { if (element.type === 'button') buttons.push(element) })
assert('trigger rendered', buttons.length === 1, String(buttons.length))
assert('trigger label', buttons[0].props['aria-label'] === 'API 扣费', buttons[0].props['aria-label'])
assert('panel closed initially', !textOf(closed).includes('每日扣费'))
assert('trigger is icon only', countByClass(closed, 'dsu-trigger-label') === 0 && countByClass(closed, 'dsu-trigger-value') === 0)
assert('trigger has no text', textOf(closed).trim() === '', `"${textOf(closed)}"`)
assert('trigger tooltip carries tokens', String(buttons[0].props.title).includes('12.3k'), buttons[0].props.title)

buttons[0].props.onClick()
// The anchored panel measures its trigger; supply a DOM-free stand-in for that node.
const stubElement = {
  getBoundingClientRect: () => ({ left: 20, top: 700, right: 60, bottom: 742, width: 40, height: 42 }),
  contains: () => false,
}
for (const slot of refSlots) if (slot !== undefined && slot.current === null) slot.current = stubElement
const fetchedBefore = requested.length
const firstOpen = await settle({ wide: true, t }, 4)
assert('open fetches again', requested.length === fetchedBefore + 1, `${requested.length} vs ${fetchedBefore}`)
assert('route', requested[0].includes('plugins/dsh-api-usage/summary'), requested[0])
assert('tz forwarded', requested[0].includes('tz='), requested[0])
assert('days forwarded', requested[0].includes('days=14'), requested[0])
assert('panel opened', textOf(firstOpen).includes('API 扣费'))

const open = await settle({ wide: true, t }, 10)
const text = textOf(open)
assert('all-time total card', text.includes('累计扣费') && text.includes('¥23.41'), text)
assert('all-time sub line', text.includes('1284 次调用 · 413M tok · 自 2026-11-30'), text)
assert('today spend card', text.includes('今日扣费') && text.includes('¥0.0042'), text)
assert('seven day spend card', text.includes('近 7 日扣费') && text.includes('¥0.0132'), text)
assert('token cards', text.includes('今日 token') && text.includes('近 7 日 token') && text.includes('12.3k'), text)
assert('cost sub line', text.includes('12.3k tok · 3 次'), text)
assert('daily chart', text.includes('每日扣费'), text)
assert('bar count', countByClass(open, 'dsu-slot') === 14, String(countByClass(open, 'dsu-slot')))
assert('bars only where money was spent', countByClass(open, 'dsu-bar') === 11, String(countByClass(open, 'dsu-bar')))
assert('no inline amount labels on the plot', countByClass(open, 'dsu-grid-line') === 0)
assert('one hover tooltip per bar slot', countByClass(open, 'dsu-tip') === 14, String(countByClass(open, 'dsu-tip')))
assert('spread summary', text.includes('最高 ¥0.0042 · 最低 ¥0.0010 · 11 天有扣费'), text)
assert('chart legend money', text.includes('账户端') && text.includes('¥0.0010') && text.includes('API 端') && text.includes('¥0.0222'), text)
assert('cache rate line', text.includes('缓存命中率'), text)
assert('channel note', text.includes('1 次 · 今日 ¥0.0010 · 1 个模型'), text)
assert('model note', text.includes('8k tok · 12 次 · API 端'), text)
assert('unpriced model', text.includes('未定价'), text)
assert('pricing basis', text.includes('按 DeepSeek 官方价（2026-12-13 核对）· 当前空闲时段'), text)
assert('unpriced warning', text.includes('2 次调用无对应价目，未计入金额'), text)
assert('wallet footer rounds the raw decimal', text.includes('账户余额 ¥4.51') && text.includes('赠送 ¥5.00'), text)
assert('usage link', findLink(open)?.props.href === 'https://platform.example/usage')
assert('scope copy', text.includes('统计 6 个会话的全部历史 · 图表显示近 14 天'), text)

const rail = await settle({ wide: false, t }, 2)
assert('rail trigger is icon only', countByClass(rail, 'dsu-trigger-label') === 0 && countByClass(rail, 'dsu-trigger-value') === 0)
assert('rail layer class', rail.props?.className === 'dsu-layer dsu-rail', String(rail.props?.className))

globalThis.fetch = async () => ({ ok: false, status: 500, async json() { return {} } })
for (const slot of effectSlots) if (slot !== undefined) slot.ran = false
const erroring = await settle({ wide: true, t }, 8)
assert('error surfaced', textOf(erroring).includes('用量服务返回错误'), textOf(erroring))
assert('stale data kept', textOf(erroring).includes('¥0.0042'), textOf(erroring))

console.log('CLIENT OK')

function countByClass(tree, className) {
  let count = 0
  walk(tree, (element) => { if (element.props?.className === className) count += 1 })
  return count
}

function findLink(tree) {
  let found
  walk(tree, (element) => { if (element.type === 'a') found = element })
  return found
}

function assert(label, condition, detail) {
  if (condition) { console.log(`ok ${label}`); return }
  const shown = detail === undefined ? '' : `: ${String(detail).slice(-320)}`
  throw new Error(`${label}${shown}`)
}

function snapshot() {
  const days = []
  for (let index = 13; index >= 0; index -= 1) {
    const day = new Date(Date.UTC(2026, 11, 8) - index * 86_400_000)
    const key = day.toISOString().slice(0, 10)
    const tokens = index === 0 ? 12_300 : (index % 4) * 4_000
    const cost = index === 0 ? 0.0042 : (index % 4) * 0.001
    days.push({
      key,
      label: key.slice(5),
      input: Math.round(tokens * 0.1),
      output: Math.round(tokens * 0.05),
      cacheRead: Math.round(tokens * 0.85),
      cacheWrite: 0,
      calls: tokens > 0 ? 3 : 0,
      tokens,
      cost,
      channels: {
        account: { cost: index === 0 ? 0.0010 : 0, tokens: index === 0 ? 5_720 : 0, calls: index === 0 ? 1 : 0 },
        api: { cost: index === 0 ? 0.0032 : cost, tokens: index === 0 ? 6_580 : tokens, calls: index === 0 ? 2 : 3 },
      },
    })
  }
  const bucketOf = fields => fields.reduce((sum, day) => ({
    input: sum.input + day.input,
    output: sum.output + day.output,
    cacheRead: sum.cacheRead + day.cacheRead,
    cacheWrite: 0,
    calls: sum.calls + day.calls,
    tokens: sum.tokens + day.tokens,
    cost: sum.cost + day.cost,
    unpricedCalls: 0,
    unpricedTokens: 0,
  }), { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, calls: 0, tokens: 0, cost: 0, unpricedCalls: 0, unpricedTokens: 0 })
  const totals = bucketOf(days)
  totals.unpricedCalls = 2
  totals.unpricedTokens = 2_400
  const window7 = bucketOf(days.slice(-7))
  const today = { key: days[days.length - 1].key, ...days[days.length - 1] }
  return {
    generatedAt: Date.UTC(2026, 11, 13, 9, 30),
    timezoneOffsetMinutes: -480,
    rangeDays: 14,
    lookbackDays: 30,
    today,
    window7,
    totals,
    lifetime: {
      input: 4_000_000,
      output: 2_000_000,
      cacheRead: 406_500_000,
      cacheWrite: 0,
      calls: 1_284,
      tokens: 412_500_000,
      cost: 23.4112,
      unpricedCalls: 2,
      unpricedTokens: 2_400,
      since: '2026-11-30',
      sessions: 6,
      truncated: false,
    },
    days,
    channels: [
      {
        id: 'account',
        input: 600, output: 120, cacheRead: 5_000, cacheWrite: 0, calls: 1, tokens: 5_720,
        cost: 0.0010, unpricedCalls: 0, unpricedTokens: 0,
        today: { cost: 0.0010, tokens: 5_720, calls: 1 },
        week: { cost: 0.0010, tokens: 5_720, calls: 1 },
        models: 1,
      },
      {
        id: 'api',
        input: 8_300, output: 1_780, cacheRead: 15_000, cacheWrite: 200, calls: 29, tokens: 60_000,
        cost: 0.0222, unpricedCalls: 2, unpricedTokens: 2_400,
        today: { cost: 0.0032, tokens: 6_580, calls: 2 },
        week: { cost: 0.0122, tokens: 24_000, calls: 12 },
        models: 2,
      },
    ],
    models: [
      { provider: 'deepseek-official', model: 'deepseek-flash', channel: 'api', tokens: 8_000, calls: 12, cost: 0.1200, unpricedCalls: 0 },
      { provider: 'deepseek-account', model: 'deepseek-v4-flash', channel: 'account', tokens: 5_720, calls: 1, cost: 0.0200, unpricedCalls: 0 },
      { provider: 'anthropic', model: 'claude-sonnet', channel: 'api', tokens: 2_400, calls: 2, cost: 0, unpricedCalls: 2 },
    ],
    pricing: {
      currency: 'CNY',
      unit: 'per 1M tokens',
      url: 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing',
      checkedAt: '2026-12-13',
      overridden: false,
      holidays: 0,
      peakNow: false,
      peerWindow: ['09:00-12:00', '14:00-18:00'],
    },
    sessions: { scanned: 6, retained: 6, failed: 0, failures: [] },
    activeDays: days.filter(day => day.calls > 0).length,
    account: {
      signedIn: true,
      usageUrl: 'https://platform.example/usage',
      wallets: [{ currency: 'CNY', balance: '4.5143442400000000' }],
      bonusWallets: [{ currency: 'CNY', balance: '5.00' }],
    },
  }
}
