import { createMap } from '../src/map.js'

const turns = [
  [
    '带妈妈去京都，三天怎么排？她喜欢看水，膝盖不太能爬坡。我们住在四条附近，想走累了就找个地方喝茶。',
    `每天只约一个地方，午饭后都可以回住处歇一会儿。
第一天就在四条附近散步，先去吹吹鸭川的风。第二天留给岚山，看完河景吃顿热饭就回来。第三天要赶车，早上可以重访前两天最喜欢的地方。`
  ],
  [
    '第一天走哪段河岸？妈妈喜欢拍照，可我怕她为了追光走太远。',
    `## 四条大桥
先在桥上看水和远山。人多时往旁边的街巷走一点，找家店坐下，等光线柔和些再出来。
## 沿河往北
体力好就朝三条大桥走一小段。让妈妈自己挑一个想拍的角度，拍完可以原路返回，不必走到下一座桥。
## 建议
从四条大桥出发。先拍一张合照，给这次旅行留个开场。`
  ],
  [
    '岚山只去半天，怎么取舍？竹林和河边都想看，但不想把上午塞满。',
    `## 先逛竹林
早点到，选一小段竹径。遇到人多或需要爬坡的地方就折返，把剩下的时间留给午饭。
## 只看河景
在渡月桥附近看山影落到水面上。找个能坐下的地方，慢慢等一艘船经过，你们也有时间聊聊天。
## 结论
把半天留给河边。以妈妈喜欢的水景为主，竹林等她当天有兴致再说。`
  ],
  [
    '第二天下雨怎么办？带着伞走不了太远，想找个能坐着看风景的地方。',
    `## 小雨看庭院
选一家有庭院的茶室，提前确认有椅子，从窗边看雨滴落进苔藓里。岚山的散步改成一段短短的往返。
## 大雨逛展
留在市区，挑一场妈妈感兴趣的展览。出发前确认开放时间，结束后就在附近吃饭。
## 建议
雨大就留在市区。早上拉开窗帘再决定，前一晚不用把两条路线都订好。`
  ],
  [
    '最后半天去哪儿？下午的车，妈妈说最舍不得第一天在四条大桥吹的风。',
    `## 重回鸭川
吃过早饭，回到第一天拍照的桥上。早晨的水面和傍晚很不一样，可以站在同一个位置，再拍一张合照。
## 车站附近
想早点把行李安顿好，就先去京都站。找家能看见街景的咖啡店，一起翻翻这几天的照片，挑几张带回家洗出来。
## 建议
再去一次鸭川。把行李先寄存在住处，约好折返的时间。临走前问问妈妈，两张合照里，她更喜欢哪一张？`
  ]
]

const reader = document.querySelector('#reader')
const transcript = document.querySelector('#transcript')
const latest = document.querySelector('#latest')
const messages = []
const targets = new Map()

function append(parent, tag, text) {
  const el = document.createElement(tag)
  el.textContent = text
  parent.append(el)
  return el
}

turns.forEach(([question, answer], i) => {
  const user = append(transcript, 'p', question)
  user.className = 'question'
  const reply = append(transcript, 'article', '')
  reply.setAttribute('aria-label', '助手')
  const headings = new Map()
  let section = reply
  for (const line of answer.split('\n')) {
    if (line.startsWith('## ')) {
      const title = line.slice(3)
      section = append(reply, 'section', '')
      if (title === '结论' || title === '建议') section.className = 'decision'
      append(section, 'h2', title)
      headings.set(title, section)
    } else {
      append(section, 'p', line)
    }
  }
  messages.push({ key: i + ':user', role: 'user', text: question },
    { key: i + ':assistant', role: 'assistant', text: answer })
  targets.set(i + ':user', { row: user })
  targets.set(i + ':assistant', { row: reply, headings })
})

const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let highlight
const map = createMap(document.querySelector('#canvas'), async ({ key, heading }) => {
  const target = targets.get(key)
  const el = target?.headings?.get(heading) ?? target?.row
  if (!el) return false
  const offset = el.getBoundingClientRect().top - reader.getBoundingClientRect().top
  reader.scrollTop += offset - 28
  highlight?.cancel()
  highlight = el.animate(
    [{ backgroundColor: 'rgba(51, 169, 191, .23)' }, { backgroundColor: getComputedStyle(el).backgroundColor }],
    { duration: reduced.matches ? 400 : 1700, easing: 'ease-out' }
  )
  return true
})
map.update(messages)

function updateButton() {
  latest.hidden = reader.scrollHeight - reader.clientHeight - reader.scrollTop < 120
}
function showLatest() {
  reader.scrollTop = reader.scrollHeight
  updateButton()
}
latest.addEventListener('click', showLatest)
reader.addEventListener('scroll', updateButton, { passive: true })
window.addEventListener('resize', updateButton)
showLatest()
