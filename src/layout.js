import { icon } from './icons.js'

export const gap = 32
export const height = 46
export const step = height + gap
export const width = 310
export const kinds = { question: '提问', answer: '回答', topic: '分支', decision: '结论' }

export function layout(graph) {
  const nodes = new Map()
  const rows = graph.rows.map((row, index) => {
    const items = row.map((node, col) => {
      const data = { ...node, index, x: row.length > 1 ? (col ? 82 : -82) : 0, width: row.length > 1 ? 146 : 234 }
      nodes.set(node.id, data)
      return data
    })
    return { items, edges: [], references: [] }
  })
  for (const edge of graph.edges) {
    const from = nodes.get(edge.from), to = nodes.get(edge.to)
    if (edge.reference) rows[to.index].references.push({ ...edge, from, to })
    else rows[from.index].edges.push({ ...edge, from, to })
  }
  return { rows, nodes, turns: graph.turns, length: Math.max(0, rows.length * step - gap) }
}

function connector(edge) {
  const a = edge.from.x, b = edge.to.x
  const line = `M${a} 0 C${a} 15 ${b} 12 ${b} ${gap - 6}`
  return `<g class="edge" role="button" tabindex="0">
    <path class="line" d="${line}"/>
    <path fill="currentColor" d="M${b - 3.5} ${gap - 7}h7l-3.5 6z"/>
    <path class="hit" d="${line}"/>
  </g>`
}

// Rows are materialized only around the viewport. Node identities are retained
// while panning so a focused button or pointer target is never re-created per pixel.
export function renderRow(row, index, data) {
  const el = document.createElement('div')
  el.className = 'row'
  el.style.top = index * step + 'px'
  for (const item of row.items) {
    const button = document.createElement('button')
    button.className = 'node ' + item.kind
    Object.assign(button.style, { width: item.width + 'px', height: height + 'px', left: item.x - item.width / 2 + 'px' })
    button.innerHTML = `<span class="symbol">${icon(item.kind)}</span><span class="text"></span>`
    button.lastChild.textContent = item.title.slice(0, 150)
    button.setAttribute('aria-label', `第 ${item.turn} 轮，${kinds[item.kind]}，${item.title.slice(0, 150)}`)
    data.set(button, item)
    el.append(button)
  }
  // A compact incoming link avoids routing wires across dozens of chat rows.
  if (row.references.length) {
    const refs = document.createElement('div')
    refs.className = 'refs'
    const node = el.firstChild
    node.style.width = '274px'
    node.style.left = '-137px'
    node.style.paddingRight = (14 + 37 * row.references.length) + 'px'
    for (const ref of row.references) {
      const button = document.createElement('button')
      button.className = 'edge reference'
      button.textContent = '↖' + ref.from.turn
      button.setAttribute('aria-label', ref.label + '，' + ref.from.title)
      data.set(button, ref)
      refs.append(button)
    }
    el.append(refs)
  }
  if (row.edges.length) {
    el.insertAdjacentHTML('beforeend', `<svg width="1" height="1" class="wires" style="top:${height}px">${row.edges.map(connector).join('')}</svg>`)
    el.querySelectorAll('.wires .edge').forEach((g, i) => {
      const edge = row.edges[i]
      data.set(g, edge)
      g.setAttribute('aria-label', edge.label + '，跳至' + edge.to.title.slice(0, 150))
    })
  }
  return el
}
