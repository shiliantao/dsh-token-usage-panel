/**
 * Client half of the API usage panel: a compact sidebar-foot action that opens
 * a window over today's and the last seven days' token billing, taken from the
 * usage records the Host half prices with the official rate table.
 */

window.__ModuleLoader__.load({
  id: 'dsh-api-usage',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'api-usage'
    const ROUTE = 'plugins/dsh-api-usage/summary'
    const RANGE_DAYS = 14
    const OPEN_REFRESH_MS = 60_000
    const CLOSED_REFRESH_MS = 300_000

    const CSS = `
.dsu-layer { position: relative; flex: 0 0 auto; display: flex; align-items: center; justify-content: center; width: 36px; height: 36px; margin: 4px 0 0; }
.dsu-layer.dsu-rail { margin: 0; }
.dsu-trigger { display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; padding: 0; border: none; border-radius: 10px; background: transparent; color: var(--dsw-alias-label-primary); font-family: inherit; cursor: pointer; }
.dsu-rail .dsu-trigger { border-radius: 50%; }
@media (hover: hover) { .dsu-trigger:hover { background: var(--dsw-alias-interactive-bg-hover); } }
.dsu-trigger[data-open] { background: var(--dsw-alias-interactive-bg-hover); }
.dsu-trigger:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; }
.dsu-panel { position: fixed; isolation: isolate; z-index: 1100; display: flex; flex-direction: column; max-height: min(68vh, 620px); overflow: hidden; border: 0; border-radius: 12px; --dsw-elevation-stroke-color: var(--dsw-alias-border-l1); box-shadow: var(--dsw-elevation-prominent); color: var(--dsw-alias-label-primary); font-size: 13px; }
.dsu-panel:focus { outline: none; }
.dsu-panel::before { position: absolute; z-index: -1; inset: 0; border-radius: inherit; background: var(--dsw-specific-menu); backdrop-filter: var(--dsw-menu-backdrop-filter); content: ''; pointer-events: none; }
.dsu-head { flex: none; display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 10px 10px 10px 14px; box-sizing: border-box; }
.dsu-head-text { min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.dsu-title { font-size: 13px; font-weight: 600; line-height: 18px; }
.dsu-sub { color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 15px; font-variant-numeric: tabular-nums; }
.dsu-head-actions { display: flex; align-items: center; gap: 2px; margin-left: auto; }
.dsu-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: none; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-secondary); font-family: inherit; font-size: 12px; cursor: pointer; }
@media (hover: hover) { .dsu-icon-btn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); } }
.dsu-icon-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; }
.dsu-icon-btn[disabled] { opacity: .5; cursor: default; }
.dsu-body { flex: 1; min-height: 0; overflow-y: auto; padding: 0 14px 12px; display: flex; flex-direction: column; gap: 14px; }
.dsu-kpis { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.dsu-total { display: flex; flex-direction: column; gap: 1px; padding: 9px 12px 10px; border-radius: 10px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); }
.dsu-total-label { color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 15px; }
.dsu-total-value { font-size: 23px; font-weight: 600; line-height: 29px; letter-spacing: -.01em; font-variant-numeric: tabular-nums; }
.dsu-total-sub { color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 15px; font-variant-numeric: tabular-nums; }
.dsu-kpi { display: flex; flex-direction: column; gap: 2px; padding: 8px 10px 9px; border-radius: 10px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); box-sizing: border-box; }
.dsu-kpi-label { color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 15px; }
.dsu-kpi-value { font-size: 19px; font-weight: 600; line-height: 24px; letter-spacing: -.01em; font-variant-numeric: tabular-nums; }
.dsu-kpi-value small { margin-left: 2px; font-size: 11px; font-weight: 500; color: var(--dsw-alias-label-tertiary); }
.dsu-kpi-sub { color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 15px; font-variant-numeric: tabular-nums; }
.dsu-section { display: flex; flex-direction: column; gap: 6px; }
.dsu-section-title { display: flex; align-items: baseline; gap: 8px; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 15px; }
.dsu-chart-summary { color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 15px; font-variant-numeric: tabular-nums; }
.dsu-chart { position: relative; display: flex; align-items: flex-start; gap: 4px; height: 96px; }
.dsu-grid { position: absolute; top: 0; left: 0; right: 0; height: 72px; pointer-events: none; }
.dsu-grid-base { position: absolute; left: 0; right: 0; bottom: 0; border-top: 1px solid var(--dsw-alias-border-l2); }
.dsu-slot { position: relative; flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 4px; }
.dsu-tip { position: absolute; bottom: 78px; display: flex; flex-direction: column; gap: 1px; padding: 4px 7px; border-radius: 8px; background: var(--dsw-alias-bg-overlay); border: 1px solid var(--dsw-alias-border-l1); box-shadow: var(--dsw-elevation-prominent); opacity: 0; pointer-events: none; transition: opacity .1s ease; white-space: nowrap; z-index: 2; }
.dsu-tip b { font-size: 12px; line-height: 16px; font-weight: 600; font-variant-numeric: tabular-nums; }
.dsu-tip i { font-style: normal; color: var(--dsw-alias-label-tertiary); font-size: 10px; line-height: 13px; font-variant-numeric: tabular-nums; }
.dsu-slot:hover .dsu-tip, .dsu-slot:focus-within .dsu-tip { opacity: 1; }
.dsu-slot[data-align='left'] .dsu-tip { left: 0; }
.dsu-slot[data-align='center'] .dsu-tip { left: 50%; transform: translateX(-50%); }
.dsu-slot[data-align='right'] .dsu-tip { right: 0; }
.dsu-bar-wrap { width: 100%; height: 72px; display: flex; align-items: flex-end; }
.dsu-bar { display: flex; flex-direction: column; justify-content: flex-end; width: 100%; border-radius: 2px; overflow: hidden; }
.dsu-seg { display: block; width: 100%; min-height: 2px; }
.dsu-slot-label { color: var(--dsw-alias-label-tertiary); font-size: 10px; line-height: 12px; font-variant-numeric: tabular-nums; }
.dsu-slot[data-today] .dsu-slot-label { color: var(--dsw-alias-label-primary); font-weight: 600; }
.dsu-legend { display: flex; flex-wrap: wrap; gap: 4px 10px; color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 15px; }
.dsu-legend span { display: inline-flex; align-items: center; gap: 5px; }
.dsu-legend b { font-weight: 500; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.dsu-dot { flex: none; width: 7px; height: 7px; border-radius: 50%; }
.dsu-models { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
.dsu-model { display: flex; flex-direction: column; gap: 3px; }
.dsu-model-head { display: flex; align-items: baseline; gap: 8px; }
.dsu-model-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 16px; }
.dsu-channel-name { display: inline-flex; align-items: center; gap: 5px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 16px; font-weight: 500; }
.dsu-model-value { flex: none; margin-left: auto; color: var(--dsw-alias-label-primary); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.dsu-track { height: 4px; border-radius: 2px; background: var(--dsw-alias-interactive-bg-hover); overflow: hidden; }
.dsu-fill { display: block; height: 100%; border-radius: inherit; background: var(--dsw-alias-chart-messages); }
.dsu-foot { flex: none; display: flex; align-items: center; gap: 8px; padding: 9px 14px 11px; border-top: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 15px; }
.dsu-wallet { color: var(--dsw-alias-label-primary); font-variant-numeric: tabular-nums; }
.dsu-link { color: var(--dsw-alias-brand-primary); text-decoration: none; white-space: nowrap; }
.dsu-link:hover { text-decoration: underline; }
.dsu-link.dsu-push { margin-left: auto; }
.dsu-note { color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; }
.dsu-note b { font-weight: 500; color: var(--dsw-alias-label-secondary); }
.dsu-warn { color: var(--dsw-alias-state-warn-primary); }
.dsu-alert { display: flex; flex-direction: column; gap: 2px; padding: 8px 10px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-primary); font-size: 12px; line-height: 17px; }
.dsu-alert-detail { color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 15px; word-break: break-word; }
.dsu-alert[data-error] { color: var(--dsw-alias-state-error-primary); }
.dsu-empty { display: flex; flex-direction: column; gap: 4px; padding: 18px 4px 22px; text-align: center; }
.dsu-empty-title { font-size: 13px; line-height: 18px; }
.dsu-empty-body { color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 17px; }
`

    const ZH = {
      'trigger.full': 'API 扣费',
      'trigger.tooltip': '今日扣费 {cost} · {tokens} tok',
      'title': 'API 扣费',
      'subtitle': '更新于 {time}',
      'kpi.today.cost': '今日扣费',
      'kpi.week.cost': '近 7 日扣费',
      'kpi.lifetime': '累计扣费',
      'kpi.today.tokens': '今日 token',
      'kpi.week.tokens': '近 7 日 token',
      'lifetime.sub': '{calls} 次调用 · {tokens} tok',
      'lifetime.since': ' · 自 {date}',
      'lifetime.truncated': '（仅最近 {sessions} 个会话）',
      'kpi.cost.sub': '{tokens} tok · {calls} 次',
      'kpi.tokens.sub': '{calls} 次调用',
      'subtitle.pending': '近 {days} 天',
      'chart.title': '每日扣费',
      'chart.aria': '每日扣费柱状图',
      'chart.tooltip': '{date} · {cost} · {tokens} tok · {calls} 次',
      'chart.tipMeta': '{date} · {tokens} tok · {calls} 次',
      'chart.summary': '最高 {peak} · 最低 {low} · {days} 天有扣费',
      'channels.title': '按通道',
      'channel.account': '账户端',
      'channel.api': 'API 端',
      'channel.note': '{calls} 次 · 今日 {today} · {models} 个模型',
      'channel.none': '窗口内无调用',
      'models.title': '按模型',
      'model.note': '{tokens} tok · {calls} 次 · {channel}',
      'model.unpriced': '{tokens} tok · {calls} 次 · 未定价',
      'cache.rate': '缓存命中率 {rate}',
      'pricing.basis': '按 DeepSeek 官方价（{date} 核对）· 当前{window}时段',
      'pricing.window.peak': '高峰',
      'pricing.window.off': '空闲',
      'pricing.override': '已应用本地价格文件',
      'pricing.unpriced': '{calls} 次调用无对应价目，未计入金额',
      'empty.title': '还没有用量记录',
      'empty.body': '开始一段对话后，这里会显示 token 扣费。',
      'loading': '正在统计会话用量…',
      'error.title': '读取用量失败',
      'error.network': '无法连接到用量服务',
      'error.server': '用量服务返回错误',
      'error.sessions': '无法读取会话日志',
      'action.retry': '重试',
      'action.refresh': '刷新',
      'action.close': '关闭',
      'unit.tokens': 'tok',
      'balance': '账户余额',
      'bonus': '赠送',
      'link.usage': '计费详情',
      'scope': '范围：近 {days} 天 · {sessions} 个会话',
      'scope.full': '统计 {sessions} 个会话的全部历史 · 图表显示近 {days} 天',
      'scope.failed': '，{failed} 个读取失败',
    }

    const EN = {
      'trigger.full': 'API spend',
      'trigger.tooltip': '{cost} today · {tokens} tok',
      'title': 'API spend',
      'subtitle': 'Updated {time}',
      'kpi.today.cost': 'Today',
      'kpi.week.cost': 'Last 7 days',
      'kpi.lifetime': 'All-time spend',
      'kpi.today.tokens': 'Tokens today',
      'kpi.week.tokens': 'Tokens, 7 days',
      'lifetime.sub': '{calls} calls · {tokens} tok',
      'lifetime.since': ' · since {date}',
      'lifetime.truncated': ' (latest {sessions} sessions only)',
      'kpi.cost.sub': '{tokens} tok · {calls} calls',
      'kpi.tokens.sub': '{calls} calls',
      'subtitle.pending': 'Last {days} days',
      'chart.title': 'Daily spend',
      'chart.aria': 'Daily spend bars',
      'chart.tooltip': '{date} · {cost} · {tokens} tok · {calls} calls',
      'chart.tipMeta': '{date} · {tokens} tok · {calls} calls',
      'chart.summary': 'Peak {peak} · low {low} · {days} days',
      'channels.title': 'By channel',
      'channel.account': 'Account',
      'channel.api': 'API key',
      'channel.note': '{calls} calls · {today} today · {models} models',
      'channel.none': 'No calls in range',
      'models.title': 'By model',
      'model.note': '{tokens} tok · {calls} calls · {channel}',
      'model.unpriced': '{tokens} tok · {calls} calls · unpriced',
      'cache.rate': 'Cache hit rate {rate}',
      'pricing.basis': 'Official DeepSeek rates (checked {date}) · {window} now',
      'pricing.window.peak': 'peak',
      'pricing.window.off': 'off-peak',
      'pricing.override': 'Local price file applied',
      'pricing.unpriced': '{calls} calls had no rate and are excluded',
      'empty.title': 'No usage recorded yet',
      'empty.body': 'Token spend appears here after a conversation.',
      'loading': 'Measuring session usage…',
      'error.title': 'Could not read usage',
      'error.network': 'The usage service is unreachable',
      'error.server': 'The usage service returned an error',
      'error.sessions': 'Session logs could not be read',
      'action.retry': 'Retry',
      'action.refresh': 'Refresh',
      'action.close': 'Close',
      'unit.tokens': 'tok',
      'balance': 'Account balance',
      'bonus': 'Bonus',
      'link.usage': 'Billing details',
      'scope': 'Range: last {days} days · {sessions} sessions',
      'scope.full': 'All history across {sessions} sessions · chart shows {days} days',
      'scope.failed': ', {failed} unreadable',
    }

    /** One colour per billing channel, taken from the host chart family. */
    const CHANNEL_COLORS = {
      account: 'var(--dsw-alias-chart-system)',
      api: 'var(--dsw-alias-chart-messages)',
    }

    /** Exact 元 amount: four decimals below ¥10, two above, never a bare zero. */
    function formatMoney(value) {
      const n = typeof value === 'number' && Number.isFinite(value) ? value : 0
      if (n < 0) return `-${formatMoney(-n)}`
      if (n === 0) return '¥0.00'
      if (n < 0.00005) return '<¥0.0001'
      if (n < 10) return `¥${n.toFixed(4)}`
      if (n < 1000) return `¥${n.toFixed(2)}`
      return `¥${Math.round(n).toLocaleString('en-US')}`
    }

    /** Compact token count: 987, 12.3k, 4.5M. */
    function formatTokens(value) {
      const n = typeof value === 'number' && Number.isFinite(value) ? value : 0
      if (n >= 1_000_000) return `${trim(n / 1_000_000)}M`
      if (n >= 1_000) return `${trim(n / 1_000)}k`
      return String(Math.round(n))
    }

    function trim(value) {
      const fixed = value >= 100 ? value.toFixed(0) : value.toFixed(1)
      return fixed.replace(/\.0$/, '')
    }

    function clock(ms, locale) {
      try {
        return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(new Date(ms))
      } catch {
        return new Date(ms).toISOString().slice(11, 16)
      }
    }

    function messageOf(error) {
      return error instanceof Error ? error.message : String(error)
    }

    /** Translate one transport failure into a short cause plus its raw detail. */
    function describeError(error, t) {
      const detail = messageOf(error)
      if (/Failed to fetch|NetworkError|load failed|ERR_/i.test(detail)) return { text: t('error.network'), detail }
      if (/HTTP 5\d\d/.test(detail)) return { text: t('error.server'), detail }
      return { text: t('error.title'), detail }
    }

    /** Cache read share of prompt tokens. */
    function cacheRate(totals) {
      const base = totals.cacheRead + totals.input + totals.cacheWrite
      return base > 0 ? `${Math.round((totals.cacheRead / base) * 100)}%` : '—'
    }

    function IconRefresh() {
      return h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M13.4 8a5.4 5.4 0 1 1-1.6-3.83', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }),
        h('path', { d: 'M13.7 2.4v3.3h-3.3', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    function IconClose() {
      return h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M4 4l8 8M12 4l-8 8', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }))
    }

    function IconUsage() {
      return h('svg', { width: 18, height: 18, viewBox: '0 0 18 18', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M3.2 14.4V9.6M7.6 14.4V5.4M12 14.4V7.8M15.2 14.4V3.4', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' }))
    }

    function Dot({ color }) {
      return h('span', { className: 'dsu-dot', style: { background: color } })
    }

    function Kpi({ label, value, unit, sub }) {
      return h('div', { className: 'dsu-kpi' },
        h('span', { className: 'dsu-kpi-label' }, label),
        h('span', { className: 'dsu-kpi-value' }, value, unit === undefined || unit === null ? null : h('small', null, unit)),
        sub === undefined || sub === null ? null : h('span', { className: 'dsu-kpi-sub' }, sub))
    }

    /** Daily spend, stacked by billing channel. */
    function Chart({ days, todayKey, t }) {
      const max = Math.max(1e-9, ...days.map(day => day.cost))
      const active = days.filter(day => day.cost > 0)
      const lowest = active.length === 0 ? 0 : Math.min(...active.map(day => day.cost))
      return h('div', { className: 'dsu-section' },
        h('div', { className: 'dsu-section-title' }, t('chart.title')),
        active.length > 1
          ? h('div', { className: 'dsu-chart-summary' }, t('chart.summary', {
            peak: formatMoney(max),
            low: formatMoney(lowest),
            days: String(active.length),
          }))
          : null,
        h('div', { className: 'dsu-chart', role: 'img', 'aria-label': t('chart.aria') },
          h('div', { className: 'dsu-grid', 'aria-hidden': true },
            h('span', { className: 'dsu-grid-base', key: 'base' })),
          days.map((day, index) => {
            const channels = day.channels ?? {}
            const label = t('chart.tooltip', {
              date: day.key,
              cost: formatMoney(day.cost),
              tokens: formatTokens(day.tokens),
              calls: String(day.calls),
            })
            return h('div', {
              key: day.key,
              className: 'dsu-slot',
              'data-today': day.key === todayKey || undefined,
              'data-align': index < 3 ? 'left' : index > days.length - 4 ? 'right' : 'center',
              'aria-label': label,
            },
            // The amount is a hover readout, never a permanent label: a value
            // printed over the plot collides with tall bars.
            h('span', { className: 'dsu-tip', 'aria-hidden': true },
              h('b', null, formatMoney(day.cost)),
              h('i', null, t('chart.tipMeta', {
                date: day.key.slice(5),
                tokens: formatTokens(day.tokens),
                calls: String(day.calls),
              }))),
            h('div', { className: 'dsu-bar-wrap' },
              day.cost <= 0
                ? null
                : h('div', { className: 'dsu-bar', style: { height: `${Math.max(2, (day.cost / max) * 100)}%` } },
                  ['account', 'api']
                    .filter(id => (channels[id]?.cost ?? 0) > 0)
                    .map(id => h('span', {
                      key: id,
                      className: 'dsu-seg',
                      style: {
                        height: `${((channels[id]?.cost ?? 0) / day.cost) * 100}%`,
                        background: CHANNEL_COLORS[id],
                      },
                    })))),
            h('span', { className: 'dsu-slot-label' }, day.label.slice(3)))
          })),
        h('div', { className: 'dsu-legend' },
          ['account', 'api'].map(id => h('span', { key: id }, h(Dot, { color: CHANNEL_COLORS[id] }), t(`channel.${id}`),
            h('b', null, formatMoney(days.reduce((sum, day) => sum + (day.channels?.[id]?.cost ?? 0), 0))))),
          h('span', null, h('b', null, t('cache.rate', { rate: cacheRateOf(days) })))))
    }

    /** Aggregate cache read share over the series. */
    function cacheRateOf(days) {
      let hit = 0
      let base = 0
      for (const day of days) {
        hit += day.cacheRead
        base += day.cacheRead + day.input + day.cacheWrite
      }
      return base > 0 ? `${Math.round((hit / base) * 100)}%` : '—'
    }

    function Channels({ channels, t }) {
      if (!Array.isArray(channels) || channels.length === 0) return null
      const max = Math.max(1e-9, ...channels.map(channel => channel.cost))
      return h('div', { className: 'dsu-section' },
        h('div', { className: 'dsu-section-title' }, t('channels.title')),
        h('ul', { className: 'dsu-models' },
          channels.map(channel => h('li', { key: channel.id, className: 'dsu-model' },
            h('div', { className: 'dsu-model-head' },
              h('span', { className: 'dsu-channel-name' },
                h(Dot, { color: CHANNEL_COLORS[channel.id] ?? 'var(--dsw-alias-chart-tools)' }),
                t(`channel.${channel.id}`)),
              h('span', { className: 'dsu-model-value' }, formatMoney(channel.cost))),
            h('div', { className: 'dsu-track' },
              h('span', {
                className: 'dsu-fill',
                style: {
                  width: `${channel.cost > 0 ? Math.max(2, (channel.cost / max) * 100) : 0}%`,
                  background: CHANNEL_COLORS[channel.id] ?? 'var(--dsw-alias-chart-tools)',
                },
              })),
            h('div', { className: 'dsu-note' }, channel.calls === 0
              ? t('channel.none')
              : t('channel.note', {
                calls: String(channel.calls),
                today: formatMoney(channel.today?.cost ?? 0),
                models: String(channel.models),
              }))))))
    }

    function Models({ models, t }) {
      if (models.length === 0) return null
      const max = Math.max(1e-9, ...models.map(model => model.cost))
      return h('div', { className: 'dsu-section' },
        h('div', { className: 'dsu-section-title' }, t('models.title')),
        h('ul', { className: 'dsu-models' },
          models.map((model) => {
            const priced = model.cost > 0 || model.unpricedCalls === 0
            return h('li', { key: `${model.channel}/${model.provider}/${model.model}`, className: 'dsu-model' },
              h('div', { className: 'dsu-model-head' },
                h('span', { className: 'dsu-model-name', title: `${model.provider} / ${model.model}` }, model.model),
                h('span', { className: 'dsu-model-value' }, priced ? formatMoney(model.cost) : '—')),
              h('div', { className: 'dsu-track' },
                h('span', {
                  className: 'dsu-fill',
                  style: { width: `${priced && model.cost > 0 ? Math.max(2, (model.cost / max) * 100) : 0}%` },
                })),
              h('div', { className: 'dsu-note' }, priced
                ? t('model.note', {
                  tokens: formatTokens(model.tokens),
                  calls: String(model.calls),
                  channel: t(`channel.${model.channel}`),
                })
                : t('model.unpriced', { tokens: formatTokens(model.tokens), calls: String(model.calls) })))
          })))
    }

    function symbol(currency) {
      if (currency === 'CNY') return '¥'
      if (currency === 'USD') return '$'
      return `${currency} `
    }

    /** The account service returns a raw decimal string; show two places. */
    function formatWallet(text, currency) {
      const value = Number.parseFloat(text)
      return Number.isFinite(value) ? `${symbol(currency)}${value.toFixed(2)}` : `${symbol(currency)}${text}`
    }

    function WalletLine({ account, t }) {
      const wallet = account?.wallets?.[0]
      const rawBonus = account?.bonusWallets?.[0]
      const bonus = rawBonus !== undefined && Number.parseFloat(rawBonus.balance) > 0 ? rawBonus : undefined
      if (wallet === undefined && bonus === undefined) return null
      return h('span', { className: 'dsu-wallet' },
        wallet === undefined ? null : `${t('balance')} ${formatWallet(wallet.balance, wallet.currency)}`,
        bonus === undefined ? null : ` · ${t('bonus')} ${formatWallet(bonus.balance, bonus.currency)}`)
    }

    function Failure({ text, detail }) {
      return h('div', { className: 'dsu-alert', role: 'alert', 'data-error': true },
        h('span', null, text),
        detail === undefined ? null : h('span', { className: 'dsu-alert-detail' }, detail))
    }

    function UsageBody({ state, load, t }) {
      const data = state.data
      const failure = state.status === 'error' ? describeError(state.error, t) : undefined

      if (data === undefined) {
        if (failure !== undefined) {
          return h('div', null,
            h(Failure, { text: failure.text, detail: failure.detail }),
            h('button', {
              type: 'button', className: 'dsu-icon-btn', style: { width: 'auto', padding: '0 10px' },
              onClick: () => { void load(true) },
            }, t('action.retry')))
        }
        return h('div', { className: 'dsu-empty' }, h('span', { className: 'dsu-note' }, t('loading')))
      }

      const unreadable = data.totals.calls === 0 && data.sessions.failed > 0
      const failed = data.sessions.failed > 0 ? t('scope.failed', { failed: String(data.sessions.failed) }) : ''
      const peakNow = data.pricing === undefined ? true : data.pricing.peakNow
      const windowLabel = peakNow ? t('pricing.window.peak') : t('pricing.window.off')

      return [
        failure === undefined ? null : h(Failure, { key: 'stale', text: failure.text, detail: failure.detail }),
        h('div', { className: 'dsu-total', key: 'lifetime' },
          h('span', { className: 'dsu-total-label' }, t('kpi.lifetime')),
          h('span', { className: 'dsu-total-value' }, formatMoney(data.lifetime.cost)),
          h('span', { className: 'dsu-total-sub' },
            t('lifetime.sub', {
              calls: String(data.lifetime.calls),
              tokens: formatTokens(data.lifetime.tokens),
            })
            + (data.lifetime.since === null || data.lifetime.since === undefined
              ? ''
              : t('lifetime.since', { date: data.lifetime.since }))
            + (data.lifetime.truncated === true
              ? t('lifetime.truncated', { sessions: String(data.sessions.scanned) })
              : ''))),
        h('div', { className: 'dsu-kpis', key: 'kpis' },
          h(Kpi, {
            label: t('kpi.today.cost'),
            value: formatMoney(data.today.cost),
            unit: null,
            sub: t('kpi.cost.sub', { tokens: formatTokens(data.today.tokens), calls: String(data.today.calls) }),
          }),
          h(Kpi, {
            label: t('kpi.week.cost'),
            value: formatMoney(data.window7.cost),
            unit: null,
            sub: t('kpi.cost.sub', { tokens: formatTokens(data.window7.tokens), calls: String(data.window7.calls) }),
          }),
          h(Kpi, {
            label: t('kpi.today.tokens'),
            value: formatTokens(data.today.tokens),
            unit: t('unit.tokens'),
            sub: t('kpi.tokens.sub', { calls: String(data.today.calls) }),
          }),
          h(Kpi, {
            label: t('kpi.week.tokens'),
            value: formatTokens(data.window7.tokens),
            unit: t('unit.tokens'),
            sub: t('kpi.tokens.sub', { calls: String(data.window7.calls) }),
          })),
        unreadable
          ? h('div', { className: 'dsu-empty', key: 'unreadable' },
            h('span', { className: 'dsu-empty-title' }, t('error.sessions')),
            h('span', { className: 'dsu-empty-body' }, `${data.sessions.failed} / ${data.sessions.scanned}`))
          : data.totals.calls === 0
            ? h('div', { className: 'dsu-empty', key: 'empty' },
              h('span', { className: 'dsu-empty-title' }, t('empty.title')),
              h('span', { className: 'dsu-empty-body' }, t('empty.body')))
            : h(Channels, { key: 'channels', channels: data.channels, t }),
        data.totals.calls === 0
          ? null
          : h(Chart, { key: 'chart', days: data.days, todayKey: data.today.key, t }),
        data.totals.calls === 0 ? null : h(Models, { key: 'models', models: data.models, t }),
        h('div', { className: 'dsu-note', key: 'pricing' },
          data.pricing === undefined
            ? null
            : [
              h('span', { key: 'basis' }, t('pricing.basis', { date: data.pricing.checkedAt, window: windowLabel })),
              data.pricing.overridden ? ` · ${t('pricing.override')}` : '',
            ]),
        data.lifetime.unpricedCalls > 0
          ? h('div', { className: 'dsu-note dsu-warn', key: 'unpriced' },
            t('pricing.unpriced', { calls: String(data.lifetime.unpricedCalls) }))
          : null,
        h('div', { className: 'dsu-note', key: 'scope' },
          t('scope.full', { days: String(data.rangeDays), sessions: String(data.lifetime.sessions) }) + failed),
      ]
    }

    function UsageAction(props) {
      const { wide } = props
      const t = typeof props.t === 'function' ? props.t : key => key
      const [open, setOpen] = React.useState(false)
      const [anchor, setAnchor] = React.useState(undefined)
      const [state, setState] = React.useState({ status: 'idle' })
      const rootRef = React.useRef(null)
      const panelRef = React.useRef(null)
      const mounted = React.useRef(true)

      React.useEffect(() => {
        mounted.current = true
        return () => { mounted.current = false }
      }, [])

      const load = React.useCallback(async (force) => {
        setState(previous => ({ status: 'loading', data: previous.data, error: undefined }))
        try {
          const url = new URL(ROUTE, document.baseURI)
          url.searchParams.set('days', String(RANGE_DAYS))
          url.searchParams.set('tz', String(new Date().getTimezoneOffset()))
          url.searchParams.set('locale', activeLocale())
          if (force) url.searchParams.set('refresh', '1')
          const response = await fetch(url.href, { credentials: 'same-origin', headers: { accept: 'application/json' } })
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          const data = await response.json()
          if (!mounted.current) return
          setState({ status: 'ready', data, error: undefined })
        } catch (error) {
          if (!mounted.current) return
          setState(previous => ({ status: 'error', data: previous.data, error: error === undefined ? 'unknown' : error }))
        }
      }, [])

      // Fixed positioning keeps the surface outside the sidebar's overflow clip;
      // the offsets are measured from the trigger before paint.
      React.useEffect(() => {
        if (!open) return undefined
        const place = () => {
          const rect = rootRef.current?.getBoundingClientRect()
          if (rect === undefined) return
          const width = Math.min(392, window.innerWidth - 24)
          const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12))
          setAnchor({ left, width, bottom: Math.max(12, window.innerHeight - rect.top + 8) })
        }
        place()
        window.addEventListener('resize', place)
        return () => { window.removeEventListener('resize', place) }
      }, [open])

      // The footer amount is a glanceable reading, so it refreshes while closed too.
      React.useEffect(() => {
        void load(false)
        const timer = window.setInterval(() => { void load(true) }, open ? OPEN_REFRESH_MS : CLOSED_REFRESH_MS)
        const onVisible = () => {
          if (document.visibilityState === 'visible' && !open) void load(false)
        }
        document.addEventListener('visibilitychange', onVisible)
        return () => {
          window.clearInterval(timer)
          document.removeEventListener('visibilitychange', onVisible)
        }
      }, [open, load])

      React.useEffect(() => {
        if (!open) return undefined
        panelRef.current?.focus?.()
        return () => { rootRef.current?.querySelector?.('button')?.focus?.() }
      }, [open, anchor])

      React.useEffect(() => {
        if (!open) return undefined
        const onPointer = (event) => {
          const element = rootRef.current
          if (element !== null && event.target instanceof Node && !element.contains(event.target)) setOpen(false)
        }
        const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
        document.addEventListener('pointerdown', onPointer, true)
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('pointerdown', onPointer, true)
          document.removeEventListener('keydown', onKey)
        }
      }, [open])

      const busy = state.status === 'loading'
      const data = state.data
      const subtitle = data === undefined
        ? t('subtitle.pending', { days: String(RANGE_DAYS) })
        : t('subtitle', { time: clock(data.generatedAt, activeLocale()) })
      const footer = data?.account !== null && data?.account !== undefined
        && (data.account.wallets !== null || data.account.usageUrl !== null)

      return h('div', { ref: rootRef, className: wide ? 'dsu-layer' : 'dsu-layer dsu-rail' },
        h('style', null, CSS),
        open && anchor !== undefined
          ? h('section', {
            className: 'dsu-panel',
            style: anchor,
            ref: panelRef,
            tabIndex: -1,
            role: 'dialog',
            'aria-label': t('title'),
            'data-api-usage-panel': '',
          },
          h('header', { className: 'dsu-head' },
            h('div', { className: 'dsu-head-text' },
              h('span', { className: 'dsu-title' }, t('title')),
              h('span', { className: 'dsu-sub' }, subtitle)),
            h('div', { className: 'dsu-head-actions' },
              h('button', {
                type: 'button',
                className: 'dsu-icon-btn',
                onClick: () => { void load(true) },
                disabled: busy,
                'aria-label': t('action.refresh'),
                title: t('action.refresh'),
              }, h(IconRefresh)),
              h('button', {
                type: 'button',
                className: 'dsu-icon-btn',
                onClick: () => { setOpen(false) },
                'aria-label': t('action.close'),
                title: t('action.close'),
              }, h(IconClose)))),
          h('div', { className: 'dsu-body' }, h(UsageBody, { state, load, t })),
          footer
            ? h('footer', { className: 'dsu-foot' },
              h(WalletLine, { account: data.account, t }),
              data.account.usageUrl
                ? h('a', { className: 'dsu-link dsu-push', href: data.account.usageUrl, target: '_blank', rel: 'noopener noreferrer' }, t('link.usage'))
                : null)
            : null)
          : null,
        h('button', {
          type: 'button',
          className: 'dsu-trigger',
          'data-open': open || undefined,
          'aria-haspopup': 'dialog',
          'aria-expanded': open,
          'aria-label': t('trigger.full'),
          title: data === undefined
            ? t('trigger.full')
            : t('trigger.tooltip', { cost: formatMoney(data.today.cost), tokens: formatTokens(data.today.tokens) }),
          onClick: () => { setOpen(value => !value) },
        },
        h(IconUsage)))
    }

    /** UI language for the Host's account metadata and the peak-window label. */
    let localeSnapshot
    function activeLocale() {
      try {
        return localeSnapshot?.active ?? 'en-US'
      } catch {
        return 'en-US'
      }
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), 'api-usage: dictionaries')
        try { localeSnapshot = ctx.locale.getSnapshot() } catch { localeSnapshot = undefined }
        if (typeof ctx.locale.subscribe === 'function') {
          ctx.effect(() => ctx.locale.subscribe(() => {
            try { localeSnapshot = ctx.locale.getSnapshot() } catch { localeSnapshot = undefined }
          }), 'api-usage: locale snapshot')
        }
        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action',
          id: 'api-usage',
          order: 30,
          label: () => 'API spend',
          locale: NS,
        }, UsageAction))
      },
    }
  },
})
