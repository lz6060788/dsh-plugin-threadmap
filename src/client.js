import { connectSession } from './session.js'
import { createMap } from './map.js'

export const inject = ['sessions', 'uiConversation']

// The native panel can be docked, floating, or absent. Use empty space under
// it when possible, leaving both its header and the chat column interactive.
function dock(aside, flow, host) {
  const port = flow.closest('[data-conversation-scroll]') ?? flow.parentElement
  let panel
  function measure() {
    const box = aside.getBoundingClientRect()
    const gutter = box.right - flow.getBoundingClientRect().right
    const top = panel ? panel.offsetTop + panel.offsetHeight + 12 : 12
    const composer = parseFloat(getComputedStyle(aside).getPropertyValue('--dsh-composer-height')) || 0
    const useLeft = !!panel && (port.clientHeight - top - composer < 300 || gutter < 292)
    host.toggleAttribute('data-avoid-right', useLeft)
    host.style.setProperty('--dock-top', (useLeft ? 12 : top) + 'px')
    host.style.setProperty('--dock-width', (gutter >= 292 ? Math.min(354, gutter - 24) : 354) + 'px')
  }
  const observer = new ResizeObserver(measure)
  for (const el of [aside, flow, port]) observer.observe(el)
  return {
    update() {
      const next = aside.querySelector('[data-session-panel]')
      if (next === panel) return
      if (panel) observer.unobserve(panel)
      panel = next
      if (panel) observer.observe(panel)
      measure()
    },
    dispose: () => observer.disconnect()
  }
}

export function apply(ctx) {
  ctx.effect(() => {
    // The native session panel already owns the single aside slot. Share its
    // sticky positioning layer without replacing the slot or editing chat rows.
    const mounts = new Map()
    const selector = '[data-chat-aside]'
    let frame, retry
    const attempts = new WeakMap()
    function schedule() {
      frame ??= requestAnimationFrame(sync)
    }
    function sync() {
      frame = undefined
      const asides = new Set(document.querySelectorAll(selector))
      for (const [aside, entry] of mounts) {
        if (!asides.has(aside) || !entry.flow.isConnected ||
          !entry.map.host.isConnected || entry.id !== entry.container.dataset.conversationSession) {
          entry.docking.dispose()
          entry.connection.dispose()
          entry.map.dispose()
          mounts.delete(aside)
        }
      }
      for (const aside of asides) {
        const container = aside.closest('[data-conversation-session]')
        const flow = container?.querySelector('[data-chat-flow]')
        if (!flow || flow.closest('[data-conversation-session]') !== container) continue
        if (!mounts.has(aside)) {
          const map = createMap(aside, node => connection.jump(node))
          let connection
          try {
            connection = connectSession(ctx, container, map.update)
          } catch (error) {
            if (!attempts.has(aside)) console.warn('[threadmap] Waiting for chat', error.name)
          }
          if (!connection) {
            map.dispose()
            const n = (attempts.get(aside) ?? 0) + 1
            attempts.set(aside, n)
            if (n < 12) retry ??= setTimeout(() => { retry = undefined; schedule() }, 450)
            continue
          }
          attempts.delete(aside)
          const docking = dock(aside, flow, map.host)
          mounts.set(aside, { id: container.dataset.conversationSession, container, flow, map, connection, docking })
        }
        mounts.get(aside).docking.update()
      }
    }
    const relevant = selector + ',[data-chat-flow],[data-session-panel]'
    const observer = new MutationObserver(records => {
      for (const change of records) {
        if (change.type === 'attributes') return schedule()
        for (const el of [...change.addedNodes, ...change.removedNodes]) {
          if (el.nodeType === 1 && (el.matches(relevant) || el.querySelector(relevant))) return schedule()
        }
      }
    })
    observer.observe(document.body, { subtree: true, childList: true, attributes: true,
      attributeFilter: ['data-conversation-session', 'data-chat-aside', 'data-chat-flow', 'data-session-panel'] })
    schedule()
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      clearTimeout(retry)
      for (const { map, connection, docking } of mounts.values()) {
        docking.dispose()
        connection.dispose()
        map.dispose()
      }
      mounts.clear()
    }
  })
}
