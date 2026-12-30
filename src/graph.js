// Only consume visible message text. No model call or persistent conversation index.
const choice = /^(?:(?:方案|选项|路线|路径|思路|方法|方向|option|plan|approach)\s*([甲乙丙丁一二三四五六七八九十A-Z]|\d+)(?=$|[\s.。、:：,，）)\-—])|([A-Z])(?=[.、:：）)]))/i
const conclusion = /^(?:总结|小结|结论|最终选择|最终建议|建议|推荐|取舍|决定|conclusion|recommendation|decision|summary)(?=$|[\s:：,，。.!！\-—])/i
const numbered = /^(?:\d+|[一二三四五六七八九十]+)(?:\.\s+|[)）、]\s*)/

function plain(line) {
  return line.trim()
    .replace(/^#{1,6}\s+|^>\s+|^[-*+]\s+/, '')
    .replace(/!?\[([^\[\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*|__|`/g, '')
    .trim()
}

function readText(text) {
  const lines = []
  const marks = []
  let fence
  for (const raw of text.split(/\r?\n/)) {
    const token = raw.match(/^ {0,3}(`{3,}|~{3,})(.*)$/)
    if (fence) {
      if (token && token[1][0] === fence[0] && token[1].length >= fence.length && !token[2].trim()) {
        fence = undefined
      } else if (raw.trim()) lines.push(raw.trim())
      continue
    }
    if (token) {
      fence = token[1]
      continue
    }
    const heading = raw.match(/^ {0,3}(#{1,6})[ \t]+(.+?)\s*$/)
    const value = plain(heading ? heading[2].replace(/\s+#+$/, '') : raw)
    if (!value) continue
    const name = value.replace(numbered, '') || value
    const decision = conclusion.test(name)
    const match = name.match(choice)
    const option = (match?.[1] || match?.[2])?.toUpperCase()
    if (heading || (!/^(?: {4}|\t| {0,3}>)/.test(raw) && (option || decision))) {
      marks.push({ at: lines.length, level: heading?.[1].length, name, option, decision })
    }
    lines.push(value)
  }
  return { lines, marks }
}

// A single parent title may sit above the parallel sections. Ignore deeper
// subsections, which belong to their own branch. Never discard a third option.
function branches(marks) {
  const headings = marks.filter(m => m.level)
  let level = headings.reduce((min, m) => Math.min(min, m.level), Infinity)
  let peers = headings.filter(m => m.level === level)
  if (peers.length === 1 && peers[0] === headings[0]) {
    level = headings.slice(1).reduce((min, m) => Math.min(min, m.level), Infinity)
    peers = headings.filter(m => m.level === level)
  }
  if (!peers.length) {
    peers = marks.filter(m => !m.level && m.option)
    if (peers.length !== 2 || peers[0].option === peers[1].option) return
  }
  const last = marks.at(-1)
  if (last?.decision && !last.level && last.at > peers.at(-1)?.at) peers.push(last)
  if (peers.length === 3 && !peers[2].decision) return
  if (peers.length < 2 || peers.length > 3 || peers[0].decision || peers[1].decision) return
  return peers
}

function firstSentence(text) {
  return text.replace(numbered, '').split(/[。！？!?]|[.]\s/, 1)[0].trim() || text
}

function messageRows({ key, role, text }, turn, previous) {
  const { lines, marks } = readText(text)
  if (!lines.length) return []
  function node(slot, kind, title, start = 0, end = lines.length, heading) {
    return {
      id: key + ':' + slot, key, turn, kind, title: firstSentence(title),
      detail: lines.slice(start, end).join('\n'),
      ...(heading && { heading })
    }
  }
  if (role === 'user') return [[node('main', 'question', lines[0])]]
  function decisionTitle(mark) {
    return mark.name.replace(conclusion, '').replace(/^[\s:：,，。.!！\-—]+/, '') || lines[mark.at + 1] || mark.name
  }
  const sections = branches(marks)
  if (!sections) {
    const decision = marks[0]?.at === 0 && marks[0].decision
    return [[decision ? node('main', 'decision', decisionTitle(marks[0])) : node('main', 'answer', lines[0])]]
  }
  const [left, right, end] = sections
  function section(mark, until, slot) {
    const title = mark.decision ? decisionTitle(mark) : mark.name
    return node(slot, mark.decision ? 'decision' : 'topic', title, mark.at, until,
      mark.level ? lines[mark.at] : undefined)
  }
  const rows = []
  // Give an orphaned pair or two successive forks a real shared parent.
  if (left.at || previous?.length !== 1) {
    const title = left.at ? lines[0] : left.name + ' / ' + right.name
    rows.push([node('main', 'answer', title, 0, left.at || lines.length)])
  }
  rows.push([section(left, right.at, 'left'), section(right, end?.at, 'right')])
  if (end) rows.push([section(end, lines.length, 'end')])
  return rows
}

function connect(a, b) {
  const edge = (label, detail) => ({ from: a.id, to: b.id, label, detail })
  if (b.kind === 'question') return edge('接着提问', '第 ' + a.turn + ' 轮之后的下一条用户消息。')
  if (b.kind === 'topic') return edge('展开', '这条回复中的一个并列部分。')
  if (a.key === b.key && b.kind === 'decision') return edge('归纳', '回复在并列内容之后给出结论或建议。')
  if (a.kind === 'question') return edge('回答', '第 ' + b.turn + ' 轮提问之后的回复。')
  return edge('继续回复', '同一轮中的下一条回复。')
}

// Index exact section names only. A repeated name is a useful link to the
// earlier passage, not evidence of a causal dependency.
function linkTopics(node, topics, edges) {
  if (node.kind === 'topic' && node.title.length >= 3 && node.title.length <= 32 &&
      !/^(?:方案|选项|方法|plan|option)\s*[甲乙丙丁一二三四A-Z\d]+$/i.test(node.title)) {
    const phrase = node.title.toLowerCase()
    const prefix = phrase.slice(0, 3)
    const bucket = topics.get(prefix) ?? []
    topics.set(prefix, [{ node, phrase }, ...bucket.filter(n => n.phrase !== phrase)].slice(0, 24))
  }
  if (node.kind !== 'question' || !topics.size) return
  const text = node.detail.slice(0, 300).toLowerCase()
  const linked = new Set()
  for (let pos = 0; pos < text.length && linked.size < 2; pos++) {
    const entries = topics.get(text.slice(pos, pos + 3))
    const match = entries?.find(n => n.node.turn < node.turn - 1 && text.startsWith(n.phrase, pos))
    if (!match || linked.has(match.node.id)) continue
    const source = match.node
    linked.add(source.id)
    edges.push({ from: source.id, to: node.id, reference: true, label: '回看第 ' + source.turn + ' 轮',
      detail: '这次提问再次提到「' + source.title + '」。点击查看原来的分支。' })
    pos += match.phrase.length - 1
  }
}

export function buildGraph(messages) {
  const rows = []
  const edges = []
  const topics = new Map()
  let turns = 0
  for (const message of messages) {
    if (!message?.key || typeof message.text !== 'string' || !['user', 'assistant'].includes(message.role)) continue
    const turn = message.role === 'user' ? turns + 1 : turns || 1
    for (const row of messageRows(message, turn, rows.at(-1))) {
      for (const a of rows.at(-1) ?? []) {
        for (const b of row) edges.push(connect(a, b))
      }
      for (const node of row) linkTopics(node, topics, edges)
      rows.push(row)
      turns = turn
    }
  }
  return { rows, edges, turns }
}
