// DSH 0.4.0-rc.1 publishes a whole-session outline and a richer, paged Chat view.
// Use turn/role keys so loading older pages upgrades the same graph nodes in place.
function readMessages(chat, outline) {
  const turns = new Map()
  for (const item of Array.isArray(outline) ? outline : []) {
    if (Number.isSafeInteger(item?.turn) && item.turn >= 0 && Number.isSafeInteger(item.seq) && item.seq >= 0)
      turns.set(item.turn, item)
  }
  for (const { turn } of chat?.navigation.items() ?? []) {
    if (!turns.has(turn)) turns.set(turn, {})
  }

  const messages = []
  const targets = new Map()
  for (const turn of [...turns.keys()].sort((a, b) => a - b)) {
    const preview = turns.get(turn)
    const add = (role, text, rowKey, suffix = '') => {
      if (typeof text !== 'string' || !text.trim()) return
      const key = `${turn}:${role}${suffix}`
      messages.push({ key, role, text: text.trim() })
      targets.set(key, { turn, rowKey, seq: preview.seq })
    }
    const location = chat?.timeline.turns.get(turn)
    const nodes = (chat?.locations.getTurn(turn) ?? []).map(k => chat.nodes.get(k))
      .filter(n => n?.visibility === 'visible')
    const inputs = nodes.filter(n => n.kind === 'user' || n.kind === 'steering')
    // The oldest loaded page may start at a follow-up, partway through a turn.
    const missingStart = !location?.start && inputs[0]?.kind === 'steering' && preview.prompt
    if (!inputs.length || missingStart) add('user', preview.prompt)
    for (const [index, node] of inputs.entries()) {
      const text = node.data.content.filter(b => b.type === 'text').map(b => b.text).join('\n')
      add('user', text, node.key, index || missingStart ? ':' + node.key : '')
    }

    // Only the closing answer belongs in the map. Earlier steps, tool calls,
    // reasoning, synthetic context and in-progress deltas never enter the graph.
    if (location?.status === 'open') continue
    const answer = nodes.findLast(n => n.kind === 'assistant-step')
    if (!answer) add('assistant', preview.response)
    else if (answer.data.status === 'settled' && !answer.data.blocks.some(b => b.kind === 'tool-call')) {
      const text = answer.data.blocks.filter(b => b.kind === 'text').map(b => b.text).join('\n\n')
      add('assistant', text, answer.key)
    }
  }
  return { messages, targets }
}

function locate(flow, target, heading) {
  if (!target?.rowKey) return null
  const rows = flow.querySelectorAll(`[data-chat-turn="${target.turn}"][data-chat-node-key]`)
  const row = [...rows].find(el => el.dataset.chatNodeKey === target.rowKey &&
    el.dataset.chatGroupPart !== 'reasoning' && !el.closest('[hidden], [data-turn-process-hidden]') &&
    el.getBoundingClientRect().height > 0)
  if (!row || !heading) return row
  const normalize = s => s.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()
  const wanted = normalize(heading)
  const candidates = [...row.querySelectorAll('h1,h2,h3,h4,h5,h6,strong')]
    .filter(el => !el.closest('[data-turn-process-inline], [data-chat-group-part="reasoning"], [hidden]'))
  return candidates.find(el => normalize(el.textContent) === wanted) ??
    candidates.find(el => wanted && normalize(el.textContent).includes(wanted)) ?? row
}

/** Connect to the mounted chat only. No persistence, session enumeration or model calls. */
export function connectSession(ctx, container, onUpdate) {
  const id = container.dataset.conversationSession
  const flow = container.querySelector('[data-chat-flow]')
  const binding = id && ctx.sessions.binding(id)
  if (!binding || !flow) return null
  const conversation = ctx.uiConversation.binding(binding)
  const source = conversation?.target('chat')
  if (!source) return null
  const session = binding.session
  const outline = session.projections.faceOf('turnOutline')
  const alive = () => !disposed && container.dataset.conversationSession === id && flow.isConnected
  let disposed = false, ticket = 0, timer, highlight
  let previous, targets, signature
  const stops = []

  function refresh() {
    if (!alive()) return
    const chat = source.getSnapshot()
    const folded = conversation.snapshot.getSnapshot().inheritedHistoryFolded
    const history = folded ? undefined : outline.getSnapshot()
    // DSH keeps the order reference stable during streaming. Turn closure
    // contributes a turn-tail row even if there was no change to the preview.
    const next = [chat?.order, history, folded, conversation.openTurn.getSnapshot()]
    if (signature?.every((value, i) => value === next[i])) return
    const result = readMessages(chat, history)
    signature = next
    targets = result.targets
    const { messages } = result
    if (previous?.length === messages.length && messages.every((m, i) =>
      previous[i].key === m.key && previous[i].text === m.text)) return
    previous = messages
    onUpdate(messages)
  }

  function schedule() {
    if (!disposed) timer ??= setTimeout(() => {
      timer = undefined
      refresh()
    }, 120)
  }

  async function jump({ key, heading }) {
    const current = ++ticket
    try {
      refresh()
      const target = targets?.get(key)
      if (!alive() || !target) return false
      // The native rail is itself virtualized. Use its underlying history loader
      // and wait for both the Chat publication and the corresponding React commit.
      let load = !target.rowKey && target.seq !== undefined
      const deadline = Date.now() + 15000
      let frames = 0
      while (alive() && ticket === current) {
        refresh()
        if (!targets.has(key)) return false
        if (load && !targets.get(key).rowKey) {
          if (session.getSnapshot?.().historyLoadStatus === 'loading') {
            if (Date.now() > deadline) return false
            await new Promise(resolve => setTimeout(resolve, 100))
            continue
          }
          // A single-page request already in flight makes loadThrough a no-op.
          load = false
          await session.loadThrough(target.seq)
          continue
        }
        const el = locate(flow, targets.get(key), heading)
        if (el) {
          const port = flow.closest('[data-conversation-scroll]') ?? flow.parentElement
          const top = port.scrollTop + el.getBoundingClientRect().top - port.getBoundingClientRect().top
          port.scrollTo({ top: Math.max(0, top - 34), behavior: 'instant' })
          highlight?.cancel()
          highlight = el.animate?.([{ backgroundColor: 'rgba(60, 157, 187, .24)' },
            { backgroundColor: 'transparent' }], { duration: 1500, easing: 'ease-out' })
          return true
        }
        if (++frames >= 75) return false
        await new Promise(resolve => setTimeout(resolve, 40))
      }
    } catch {
      // A window may be detached or a session closed while the page is loading.
    }
    return false
  }

  function dispose() {
    disposed = true
    clearTimeout(timer)
    highlight?.cancel()
    for (const stop of stops.splice(0)) stop()
  }

  try {
    for (const store of [source, outline, conversation.snapshot, conversation.openTurn])
      stops.push(store.subscribe(schedule))
    refresh()
  } catch (error) {
    dispose()
    throw error
  }
  return { jump, dispose }
}
