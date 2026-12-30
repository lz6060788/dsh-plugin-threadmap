import assert from 'node:assert/strict'
import test from 'node:test'
import { buildGraph } from '../src/graph.js'

const user = (text, key = 'u') => ({ key, role: 'user', text })
const reply = (text, key = 'a') => ({ key, role: 'assistant', text })

test('ignores missing text and non-conversation events', () => {
  const input = [null, user('  '), { key: 'internal', role: 'system', text: 'ignored' }, reply(null)]
  assert.deepEqual(buildGraph(input), { rows: [], edges: [], turns: 0 })
})

test('separate questions advance the turn, successive answers share it', () => {
  const input = [user('怎么同步？还有什么限制？'), user('先讲原理', 'u2'), reply('先本地保存。然后同步。'), reply('离线也能用。', 'a2')]
  const { rows, edges, turns } = buildGraph(input)
  assert.equal(turns, 2)
  assert.deepEqual(rows.flat().map(n => n.turn), [1, 2, 2, 2])
  assert.deepEqual(rows.flat().map(n => n.title), ['怎么同步', '先讲原理', '先本地保存', '离线也能用'])
  assert.equal(rows[0][0].detail, input[0].text)
  assert.deepEqual(edges.map(e => e.label), ['接着提问', '回答', '继续回复'])
})

test('two Markdown siblings fan out and converge at an explicit conclusion', () => {
  const input = [user('怎么存？'), reply([
    '## 1. **本地**', '无网可用', '### 代价', '手动备份',
    '## 2. 云端', '跨端同步', '## 结论', '先保存在本地。再开同步。'
  ].join('\n')), user('如何备份？', 'u2')]
  const { rows, edges } = buildGraph(input)
  assert.deepEqual(rows.map(row => row.map(n => n.kind)), [['question'], ['topic', 'topic'], ['decision'], ['question']])
  const [a, b] = rows[1]
  assert.equal(a.heading, '1. 本地')
  assert.equal(a.title, '本地')
  assert.match(a.detail, /手动备份/)
  assert.doesNotMatch(a.detail, /跨端同步/)
  assert.match(b.detail, /跨端同步/)
  assert.equal(rows[2][0].title, '先保存在本地')
  assert.deepEqual(edges.map(e => e.label), ['展开', '展开', '归纳', '归纳', '接着提问'])
  assert.equal(edges[2].to, edges[3].to)
  assert.equal(edges[0].from, edges[1].from)
})

test('an introduction before a pair of headings remains searchable', () => {
  const { rows } = buildGraph([user('怎么保存？'), reply('# 存储\n两种选择\n## 本地\n无网可用\n## 云端\n跨端同步')])
  assert.equal(rows[1][0].detail, '存储\n两种选择')
  assert.equal(rows[2].length, 2)
})

test('recognizes explicit alternatives without treating general lists or examples as forks', () => {
  const pair = '- **方案 A**：本地\n- **方案 B**：云端'
  const graph = text => buildGraph([user('如何备份？'), reply(text)])
  assert.deepEqual(graph(pair + '\n建议：本地').rows.map(r => r.length), [1, 2, 1])
  for (const text of [
    pair + '\n- 方案 C：混合', '## 一\n## 二\n## 三', '1. 安装\n2. 重启',
    '方案 A：优点\n方案 A：缺点', 'A first line.\nA second line.', 'A: x\nB: y\nC: z',
    '````md\n```\n## first\n## second\n```\n````', '~~~\n' + pair + '\n~~~',
    '> ## quoted\n> ## example', '    ## one\n    ## two'
  ]) {
    assert.deepEqual(graph(text).rows.map(r => r.length), [1, 1], text)
  }
})

test('decision titles use the actual recommendation and retain version numbers', () => {
  const graph = buildGraph([user('1. 更新到哪个版本？'), reply('## 建议\n3.14 版本。保持兼容。')])
  assert.equal(graph.rows[0][0].title, '更新到哪个版本')
  assert.equal(graph.rows[1][0].kind, 'decision')
  assert.equal(graph.rows[1][0].title, '3.14 版本')
})

test('history prepends preserve node IDs, even for an initial partial turn', () => {
  const input = [reply('## 端侧\n第一项\n## 云端\n第二项'), user('继续', 'u2')]
  const ids = messages => buildGraph(messages).rows.flat().filter(n => n.kind === 'topic').map(n => n.id)
  assert.deepEqual(ids(input), ids([user('先比较'), ...input]))
})

test('a question revisiting named branches links to the earlier sections', () => {
  const { edges, rows } = buildGraph([user('两个方向？'), reply('## 空间布局\n一楼\n## 活动方案\n读书会'),
    user('预算是多少', 'u2'), reply('还未确定', 'a2'), user('综合空间布局和活动方案，如何实施？', 'u3')])
  const refs = edges.filter(e => e.reference)
  assert.deepEqual(refs.map(e => e.from), rows[1].map(n => n.id))
  assert.ok(refs.every(e => e.to === rows.at(-1)[0].id))
})

test('generic option names do not create references in a long transcript with consecutive forks', () => {
  const input = Array.from({ length: 1000 }, (_, i) =>
    i % 4 === 1 ? user('问题 ' + i, 'q' + i) : reply('## 方案 A\n## 方案 B', 'r' + i))
  const { rows, edges } = buildGraph(input)
  const index = new Map()
  rows.forEach((row, i) => {
    assert.ok(row.length >= 1 && row.length <= 2)
    for (const node of row) {
      assert.ok(!index.has(node.id))
      assert.ok(node.key && node.title && node.detail)
      index.set(node.id, i)
    }
  })
  for (const { from, to, detail, label } of edges) {
    assert.equal(index.get(to), index.get(from) + 1)
    assert.ok(detail && label)
    assert.ok(rows[index.get(to)].length === 1 || rows[index.get(from)].length === 1)
  }
})
