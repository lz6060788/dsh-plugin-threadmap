import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { connectSession } from '../src/session.js'

function observable(value) {
  const listeners = new Set()
  return {
    listeners,
    getSnapshot: () => value,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    set(next) { value = next; for (const fn of listeners) fn() }
  }
}

const user = (key, text, kind = 'user') => ({
  key, kind, visibility: 'visible', data: { content: [{ type: 'text', text }, { type: 'image', url: 'private' }] }
})
const answer = (key, text, status = 'settled') => ({
  key, kind: 'assistant-step', visibility: 'visible',
  data: { status, blocks: [{ kind: 'reasoning', text: 'private' }, { kind: 'text', text }] }
})

function snapshot(turns, open) {
  const nodes = new Map(Object.values(turns).flat().map(n => [n.key, n]))
  const ids = Object.keys(turns).map(Number)
  return {
    order: [...nodes.keys()], nodes,
    timeline: { turns: new Map(ids.map(id => [id, { status: id === open ? 'open' : 'closed' }])) },
    navigation: { items: () => ids.map(turn => ({ turn })) },
    locations: { getTurn: t => (turns[t] ?? []).map(n => n.key) }
  }
}

function fixture(initial, history = []) {
  const chat = observable(initial), outline = observable(history)
  const state = observable({}), openTurn = observable(undefined)
  const seen = [], loaded = [], scroll = [], rows = []
  const session = {
    projections: { faceOf: name => name === 'turnOutline' && outline },
    loadThrough: async seq => { loaded.push(seq) }
  }
  const ctx = {
    sessions: { binding: id => id === 's1' && { session } },
    uiConversation: { binding: () => ({
      target: name => name === 'chat' && chat, snapshot: state, openTurn
    }) }
  }
  const port = {
    scrollTop: 30, getBoundingClientRect: () => ({ top: 100 }), scrollTo: options => scroll.push(options.top)
  }
  const flow = { isConnected: true, closest: () => port, querySelectorAll: () => rows }
  const container = { dataset: { conversationSession: 's1' }, querySelector: () => flow }
  const connection = connectSession(ctx, container, messages => seen.push(messages))
  return { chat, outline, state, openTurn, seen, loaded, rows, scroll, container, session, ...connection }
}

function element(key, top, headings = []) {
  return {
    dataset: { chatNodeKey: key }, closest: () => null, querySelectorAll: () => headings,
    getBoundingClientRect: () => ({ top, height: 80 }),
    animate() { this.highlighted = true; return { cancel() {} } }
  }
}

test('only visible input, steering and final text survive the Chat projection', () => {
  const s = fixture(snapshot({
    4: [user('u', '请比较'), user('ctx', 'private', 'context'), answer('a', '中间步骤'),
      user('s', '加上价格', 'steering'), answer('b', '最终结论'), { ...answer('c', 'private'), visibility: 'hidden' }],
    5: [answer('d', '未完成', 'running')],
    6: [answer('e', '中断', 'interrupted')]
  }))
  assert.deepEqual(s.seen[0], [
    { key: '4:user', role: 'user', text: '请比较' },
    { key: '4:user:s', role: 'user', text: '加上价格' },
    { key: '4:assistant', role: 'assistant', text: '最终结论' }
  ])
  s.dispose()
})

test('history jump loads by sequence and preserves keys while upgrading outlines to full text', async () => {
  const s = fixture(snapshot({ 8: [user('u8', '最新')] }), [
    { turn: 8, seq: 50, prompt: '预览' }, { turn: 1, seq: 0, prompt: '旧…', response: '答…' }
  ])
  const keys = s.seen[0].map(m => m.key)
  assert.deepEqual(keys, ['1:user', '1:assistant', '8:user'])
  const section = Object.assign(element('', 520), { textContent: '方案 A' })
  const reasoning = element('a1', 200)
  reasoning.dataset.chatGroupPart = 'reasoning'
  s.session.loadThrough = async seq => {
    s.loaded.push(seq)
    s.chat.set(snapshot({ 1: [user('u1', '旧问题'), answer('a1', '## 方案 A')], 8: [user('u8', '最新')] }))
    setTimeout(() => s.rows.push(reasoning, element('a1', 340, [section])), 10)
  }
  assert.equal(await s.jump({ key: '1:assistant', heading: '方案 A' }), true)
  assert.deepEqual(s.loaded, [0])
  assert.deepEqual(s.seen.at(-1).map(m => m.key), keys)
  assert.deepEqual(s.seen.at(-1).map(m => m.text), ['旧问题', '## 方案 A', '最新'])
  assert.deepEqual(s.scroll, [416])
  assert.equal(section.highlighted, true)
  s.dispose()
})

test('folding, open turn updates, streaming coalescing and subscription cleanup', async () => {
  const s = fixture(snapshot({ 3: [user('u', '问题'), answer('a', '撰写中')] }, 3),
    [{ turn: 1, seq: 1, prompt: '继承内容' }])
  s.state.set({ inheritedHistoryFolded: true })
  s.openTurn.set(3)
  for (let i = 0; i < 40; i++) s.chat.set(snapshot({ 3: [user('u', '问题'), answer('a', String(i), 'running')] }, 3))
  await wait(160)
  assert.equal(s.seen.length, 2)
  assert.deepEqual(s.seen.at(-1).map(m => m.text), ['问题'])
  assert.equal(await s.jump({ key: '1:user' }), false)
  s.openTurn.set(undefined)
  s.chat.set(snapshot({ 3: [user('u', '问题'), answer('a', '答案')] }))
  await wait(160)
  assert.deepEqual(s.seen.at(-1).map(m => m.text), ['问题', '答案'])
  s.chat.set(snapshot({}))
  s.dispose()
  s.dispose()
  for (const store of [s.chat, s.state, s.outline, s.openTurn]) assert.equal(store.listeners.size, 0)
  await wait(160)
  assert.equal(s.seen.length, 3)
})

test('switching sessions cancels a pending jump without scrolling the next conversation', async () => {
  const s = fixture(snapshot({}), [{ turn: 1, seq: 42, prompt: '旧内容' }])
  const jump = s.jump({ key: '1:user' })
  s.container.dataset.conversationSession = 's2'
  assert.equal(await jump, false)
  assert.deepEqual(s.scroll, [])
  s.dispose()
})

test('a partially loaded turn keeps its prompt while paging past a concurrent history pull', async () => {
  const followup = user('u2', '再比较一下', 'steering')
  const s = fixture(snapshot({ 2: [followup] }), [{ turn: 2, seq: 3, prompt: '开头…' }])
  assert.deepEqual(s.seen[0].map(m => m.key), ['2:user', '2:user:u2'])
  let loading = true
  s.session.getSnapshot = () => ({ historyLoadStatus: loading ? 'loading' : 'pendingConsumption' })
  s.session.loadThrough = async seq => {
    s.loaded.push(seq)
    s.chat.set(snapshot({ 2: [user('u1', '开头全文'), followup] }))
    s.rows.push(element('u1', 204))
  }
  const pending = s.jump({ key: '2:user' })
  assert.deepEqual(s.loaded, [])
  loading = false
  assert.equal(await pending, true)
  assert.deepEqual(s.loaded, [3])
  assert.deepEqual(s.seen.at(-1).map(m => m.key), ['2:user', '2:user:u2'])
  assert.deepEqual(s.scroll, [100])
  s.dispose()
})
