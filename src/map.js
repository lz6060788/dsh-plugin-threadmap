import { buildGraph } from './graph.js'
import { height, step, width, kinds, layout, renderRow } from './layout.js'
import { icon } from './icons.js'
import styles from './map.css'

const clamp = (v, a, b) => Math.min(Math.max(a, v), b)
const button = (action, label, glyph = action) =>
  `<button data-action="${action}" title="${label}" aria-label="${label}">${icon(glyph)}</button>`

const template = `
<button class="pill" data-action="fold" title="展开对话脉络">${icon('map',18)}对话脉络</button>
<section class="panel" aria-label="对话脉络">
  <header>
    <span class="brand">${icon('map',19)}</span><strong>对话脉络</strong><span class="count"></span>
    ${button('search','搜索对话')}${button('switch','切换左右位置')}
    ${button('expand','放大窗口')}${button('fold','收起')}
  </header>
  <div class="filter" hidden>
    <input aria-label="搜索对话" placeholder="搜索问题或回答" autocomplete="off" spellcheck="false">
    <span class="results"></span>
    ${button('prev','上一处','up')}${button('next','下一处','down')}${button('close','关闭搜索')}
  </div>
  <div class="viewport" tabindex="0" aria-label="对话图，滚轮缩放，拖动平移，方向键浏览">
    <div class="world"></div>
    <div class="track" title="拖动浏览全程"><div class="thumb"></div></div>
    <div class="tip" role="tooltip" hidden><b></b><div class="excerpt"></div></div>
    <div class="status" role="status" hidden></div>
  </div>
  <footer>
    ${button('minus','缩小','fold')}<button class="percent" data-action="reset" title="恢复原始比例"></button>${button('plus','放大')}
    <span class="divider"></span>${button('fit','缩放至概览')}
    <span class="turn"></span>${button('up','上一轮')}${button('down','下一轮')}${button('last','定位到最新消息')}
  </footer>
</section>`

export function createMap(aside, jump) {
  const host = document.createElement('dsh-threadmap')
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML = '<style>' + styles + '</style>' + template
  const $ = selector => root.querySelector(selector)
  const control = name => $(`[data-action="${name}"]`)
  const view = $('.viewport'), world = $('.world'), tip = $('.tip'), track = $('.track'), thumb = $('.thumb')
  const search = $('input'), status = $('.status')
  const data = new WeakMap(), rendered = new Map()
  let graph, x = 0, y = 0, zoom = 1, w = 0, h = 0, follow = true, selected, activeTurn = 1
  let matches = [], found = new Set(), matchIndex = 0
  let drag, ignoreClick, tipTimer, noticeTimer, request = 0
  host.hidden = true
  aside.append(host)

  function hideTip() {
    clearTimeout(tipTimer)
    tip.hidden = true
  }

  function showTip(target) {
    hideTip()
    const item = data.get(target)
    if (!item || drag) return
    tipTimer = setTimeout(() => {
      if (!target.isConnected) return
      const rect = target.getBoundingClientRect()
      tip.classList.toggle('above', rect.top + rect.height / 2 > view.getBoundingClientRect().top + h / 2)
      $('b').textContent = item.to ? item.label : `第 ${item.turn} 轮 · ${kinds[item.kind]}`
      $('.excerpt').textContent = item.to
        ? `${item.from.title.slice(0, 38)} → ${item.to.title.slice(0, 38)}\n${item.detail}`
        : item.detail.slice(0, 600)
      tip.hidden = false
    }, 160)
  }

  function paint() {
    if (!w || !h || !graph?.rows.length) return
    const half = h / (2 * zoom)
    const margin = Math.min(20 / zoom, half)
    const limit = Math.min(graph.length / 2, half - margin)
    const range = Math.max(0, width / 2 - (w / 2 - 20) / zoom)
    x = clamp(x, -range, range)
    y = follow ? graph.length - limit : clamp(y, limit, graph.length - limit)
    world.style.transform = `translate(${w / 2 - x * zoom}px,${h / 2 - y * zoom}px) scale(${zoom})`
    const first = Math.max(0, Math.floor((y - half) / step) - 1)
    const last = Math.min(graph.rows.length - 1, Math.ceil((y + half) / step) + 1)
    for (const [i, row] of rendered) {
      if (i < first || i > last) {
        row.remove()
        rendered.delete(i)
      }
    }
    for (let i = first; i <= last; i++) {
      if (!rendered.has(i)) {
        const row = renderRow(graph.rows[i], i, data)
        rendered.set(i, row)
        const after = rendered.get(i + 1)
        if (after) after.before(row)
        else world.append(row)
      }
      rendered.get(i).querySelectorAll('.node').forEach(el => {
        const id = data.get(el).id
        el.classList.toggle('current', id === selected)
        el.classList.toggle('match', found.has(id))
      })
    }
    const center = clamp(Math.round((y - height / 2) / step), 0, graph.rows.length - 1)
    activeTurn = follow ? graph.turns : graph.rows[center].items[0].turn
    $('.turn').textContent = activeTurn + ' / ' + graph.turns
    $('.percent').textContent = Math.round(zoom * 100) + '%'
    control('up').disabled = activeTurn === 1
    control('down').disabled = activeTurn === graph.turns
    control('minus').disabled = zoom <= .16
    control('plus').disabled = zoom >= 2.5
    track.hidden = graph.length <= limit * 2
    if (!track.hidden) {
      const size = Math.max(18, (h - 14) * (limit * 2 / graph.length))
      thumb.style.height = size + 'px'
      thumb.style.top = (h - 14 - size) * (y - limit) / (graph.length - 2 * limit) + 'px'
    }
  }

  function focus(item, readable = true) {
    if (!item) return
    hideTip()
    follow = false
    selected = item.id
    if (readable && zoom < .77) zoom = 1
    x = item.x
    y = item.index * step + height / 2
    paint()
  }

  function scale(value, dx = 0, dy = 0) {
    hideTip()
    const next = clamp(value, .16, 2.5)
    x += dx * (1 / zoom - 1 / next)
    y += dy * (1 / zoom - 1 / next)
    zoom = next
    follow = false
    paint()
  }

  function latest() {
    x = 0
    zoom = Math.min(1, (w - 28) / width)
    follow = true
    selected = graph.rows.at(-1)?.items[0].id
    paint()
  }

  function turn(delta) {
    const target = clamp(activeTurn + delta, 1, graph.turns)
    const node = graph.rows.find(row => row.items[0].turn === target)?.items[0]
    if (!node) return
    focus(node)
    // At either boundary the camera cannot center the first / last row.
    activeTurn = target
    $('.turn').textContent = activeTurn + ' / ' + graph.turns
    control('up').disabled = activeTurn === 1
    control('down').disabled = activeTurn === graph.turns
  }

  function find(delta, preserve = false) {
    const term = search.value.trim().toLowerCase()
    if (!delta) {
      const previous = preserve && matches[matchIndex]
      matches = term ? [...graph.nodes.values()].filter(item => item.detail.toLowerCase().includes(term)) : []
      found = new Set(matches.map(m => m.id))
      matchIndex = previous ? Math.max(0, matches.findIndex(m => found.has(previous.id)
        ? m.id === previous.id : m.key === previous.key)) : 0
    } else if (matches.length) matchIndex = (matchIndex + delta + matches.length) % matches.length
    $('.results').textContent = !term ? '' : matches.length ? `${matchIndex + 1} / ${matches.length}` : '无匹配'
    control('prev').disabled = control('next').disabled = matches.length < 2
    if (matches.length && !preserve) focus(matches[matchIndex])
    else paint()
  }

  function toggleSearch() {
    const open = $('.filter').hidden
    $('.filter').hidden = !open
    control('search').setAttribute('aria-pressed', open)
    if (open) search.focus()
    else {
      search.value = ''
      control('search').focus({ preventScroll: true })
    }
    find()
  }

  async function navigate(item) {
    const node = item.reference ? item.from : item.to ?? item
    if (item.reference) focus(node)
    const id = ++request
    hideTip()
    selected = node.id
    paint()
    clearTimeout(noticeTimer)
    status.hidden = true
    noticeTimer = setTimeout(() => {
      status.textContent = '正在加载原文…'
      status.hidden = false
    }, 240)
    let success = false
    try { success = await jump(node) } catch { /* report below */ }
    if (id !== request) return
    clearTimeout(noticeTimer)
    status.hidden = success
    if (!success) {
      status.textContent = '未找到原文，请加载更早消息后重试'
      noticeTimer = setTimeout(() => { status.hidden = true }, 2800)
    } else {
      const column = aside.closest('[data-conversation-session]')?.querySelector('[data-chat-flow]')?.getBoundingClientRect()
      const box = host.getBoundingClientRect()
      if (host.hasAttribute('large') || aside.clientWidth < 700 ||
          (column && column.right > box.left && column.left < box.right)) host.setAttribute('collapsed', '')
    }
  }

  const actions = {
    fold: () => { host.toggleAttribute('collapsed') },
    expand: () => {
      const large = host.toggleAttribute('large')
      const el = control('expand')
      el.innerHTML = icon(large ? 'shrink' : 'expand')
      el.title = large ? '还原窗口' : '放大窗口'
      el.setAttribute('aria-label', el.title)
    },
    switch: () => { host.toggleAttribute('flipped') },
    search: toggleSearch, close: toggleSearch,
    prev: () => find(-1), next: () => find(1),
    plus: () => scale(zoom * 1.2), minus: () => scale(zoom / 1.2),
    fit: () => {
      x = 0
      y = graph.length / 2
      scale(Math.min((w - 32) / width, (h - 36) / graph.length, 1.35))
    },
    reset: () => scale(1), last: latest,
    up: () => turn(-1), down: () => turn(1)
  }
  root.addEventListener('click', event => {
    const target = event.target.closest('[data-action],.node,.edge')
    if (!target) return
    if (target.dataset.action) actions[target.dataset.action]()
    else if (!ignoreClick || !event.detail) navigate(data.get(target))
  })
  search.addEventListener('input', () => find())
  root.addEventListener('keydown', event => {
    if (event.isComposing) return
    const key = event.key
    if (key === 'Escape') {
      if (!$('.filter').hidden) toggleSearch()
      else if (!host.hasAttribute('collapsed')) actions.fold()
    } else if (event.target === search) {
      if (key === 'Enter') find(event.shiftKey ? -1 : 1)
      else return
    } else if (event.target.matches('g.edge') && (key === 'Enter' || key === ' ')) {
      navigate(data.get(event.target))
    } else {
      const fn = { ArrowUp: actions.up, ArrowDown: actions.down, End: latest,
        Home: () => focus(graph.rows[0].items[0]), '+': actions.plus, '=': actions.plus,
        '-': actions.minus, '0': actions.reset }[key]
      if (!fn) return
      fn()
    }
    event.preventDefault()
    event.stopPropagation()
  })
  view.addEventListener('wheel', event => {
    event.preventDefault()
    event.stopPropagation()
    const rect = view.getBoundingClientRect()
    const delta = event.deltaY * (event.deltaMode ? 16 : 1)
    scale(zoom * Math.exp(-clamp(delta, -180, 180) * .002), event.clientX - rect.left - w / 2, event.clientY - rect.top - h / 2)
  }, { passive: false })

  function scrub(clientY) {
    const half = (h / 2 - 20) / zoom
    const offset = clientY - track.getBoundingClientRect().top - drag.offset
    const progress = clamp(offset / (track.clientHeight - thumb.offsetHeight), 0, 1)
    follow = progress >= .999
    y = half + progress * (graph.length - 2 * half)
    paint()
  }
  view.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag) return
    hideTip()
    ignoreClick = false
    const rail = track.contains(event.target)
    drag = { id: event.pointerId, x, y, startX: event.clientX, startY: event.clientY, rail,
      offset: event.target === thumb ? event.clientY - thumb.getBoundingClientRect().top : thumb.offsetHeight / 2 }
    if (rail) {
      view.setPointerCapture(event.pointerId)
      scrub(event.clientY)
    }
  })
  view.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return
    if (!event.buttons) { endDrag(); return }
    if (drag.rail) return scrub(event.clientY)
    const dx = event.clientX - drag.startX, dy = event.clientY - drag.startY
    if (!ignoreClick && Math.hypot(dx, dy) < 4) return
    view.setPointerCapture(event.pointerId)
    view.classList.add('dragging')
    ignoreClick = true
    follow = false
    x = drag.x - dx / zoom
    y = drag.y - dy / zoom
    paint()
  })
  function endDrag() {
    drag = undefined
    view.classList.remove('dragging')
  }
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) view.addEventListener(event, endDrag)
  for (const event of ['pointerover', 'focusin']) view.addEventListener(event, e => {
    const el = e.target.closest('.node,.edge')
    if (el && !el.contains(e.relatedTarget)) showTip(el)
  })
  for (const event of ['pointerout', 'focusout']) view.addEventListener(event, e => {
    if (!e.target.closest('.node,.edge')?.contains(e.relatedTarget)) hideTip()
  })

  const observer = new ResizeObserver(() => {
    hideTip()
    if (view.clientWidth && view.clientHeight) {
      const initial = !w || (follow && view.clientWidth !== w)
      w = view.clientWidth
      h = view.clientHeight
      if (initial) zoom = Math.min(1, (w - 28) / width)
      paint()
    }
  })
  observer.observe(view)

  function update(messages) {
    const anchor = graph?.rows[clamp(Math.round(y / step), 0, graph.rows.length - 1)]?.items[0]
    const prev = graph?.nodes.get(selected)
    graph = layout(buildGraph(messages))
    host.hidden = !graph.rows.length
    hideTip()
    rendered.clear()
    world.replaceChildren()
    $('.count').textContent = graph.turns + ' 轮'
    const resolve = old => old && (graph.nodes.get(old.id) ?? [...graph.nodes.values()].find(n => n.key === old.key))
    selected = (!follow && resolve(prev) || graph.rows.at(-1)?.items[0])?.id
    const nextAnchor = !follow && resolve(anchor)
    if (nextAnchor) y += (nextAnchor.index - anchor.index) * step
    if (search.value) find(0, true)
    else paint()
  }
  function dispose() {
    ++request
    observer.disconnect()
    clearTimeout(tipTimer)
    clearTimeout(noticeTimer)
    host.remove()
  }
  return { host, update, dispose }
}
