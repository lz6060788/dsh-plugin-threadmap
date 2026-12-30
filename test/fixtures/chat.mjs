import { randomUUID } from 'node:crypto'
import { basename, dirname, resolve } from 'node:path'
import { writeFile } from 'node:fs/promises'

export const name = 'threadmap-fixture'
export const inject = ['sessionData', 'sessions', 'sessionPersistence', 'workspaceRegistry']

const turns = [
  ['如何设计一座社区图书馆？', '## 空间布局\n读者可以在靠窗的区域安静阅读。\n\n## 活动方案\n社区可以在另一侧举办亲子阅读和读书会。\n\n## 建议\n先规划动线，再用周末活动检验隔音。'],
  ['先看空间布局，安静区和活动区怎么分？', '把安静区放在靠窗的一侧，长桌正对庭院。活动区靠近入口，两边用书架和带门的走廊隔开。'],
  ['安静区可以摆多少座位？', '沿窗放 3 张长桌，每张安排 6 个座位。再配 6 张单人桌，合计 24 个座位。'],
  ['另外，活动方案有什么想法？', '建议先试办两个项目。周六上午做亲子绘本共读，周三晚上留给成人读书会。'],
  ['亲子绘本共读如何组织？', '每场接待 8 个家庭。前 15 分钟讲故事，接着由家长和孩子一起做手工，最后留 10 分钟交流。'],
  ['成人读书会用什么形式？', '每月选一本书，轮流推荐章节。活动前发 3 个开放问题，到场后分组交流，再推选代表分享。'],
  ['回到空间布局，活动区需要哪些设施？', '采用可叠放的椅子和四张带轮的桌子。收起桌子可以围坐读书，拼成长桌可以做手工。'],
  ['活动区怎么控制噪声？', '在活动区与安静区之间加一道隔音门，把扩音设备朝向入口，故事时间避开晚间自习。'],
  ['综合空间布局和活动方案，列出开馆前的准备。', '## 开馆计划\n\n1. 先布置 24 个固定座位。\n2. 在活动区试摆两种桌椅布局。\n3. 邀请邻居试读，检查隔音效果并收集反馈。'],
  ['最后总结一下试运营怎么安排。', '## 周六亲子共读\n上午十点开始，每场接待八个家庭。\n\n## 周三成人读书会\n晚上七点开始，每月共读一本书。\n\n## 建议\n试运营四周后复盘。每周记录到场人数和安静区的反馈，月底决定是否增加场次。']
]

if (process.env.THREADMAP_TEST_LONG) {
  const filler = Array.from({ length: 240 }, (_, i) => [
    '第 ' + (i + 1) + ' 份记录怎么归档？',
    '编号以后放在目录中。' + '保留同一份记录的时间、主题和场地。'.repeat(12)
  ])
  turns.splice(3, 0, ...filler)
}

// Populate only a fresh test home, via DSH's own store. No prompt is dispatched.
export async function apply(ctx) {
  const home = process.env.DSH_HOME
  if (!home || home !== process.env.THREADMAP_TEST_HOME ||
      !basename(home).startsWith('host-') || basename(dirname(home)) !== '.local') {
    throw new Error('Refusing to seed a non-test DSH_HOME')
  }
  const id = randomUUID()
  const workspace = await ctx.workspaceRegistry.create(process.cwd(), '城市设计工作室')
  const data = await ctx.sessionData.create(id, { cwd: process.cwd(), agentPreset: 'standard' })
  try {
    const session = ctx.sessions.prepare(data, { mode: 'create' })
    await data.flush()
    const detach = ctx.sessions.enter(session)
    try {
      ctx.sessions.announce(session)
      session.append('session/title', { title: '社区图书馆设计', source: { kind: 'user' }, messageSeqs: [] })
      for (const [index, [question, answer]] of turns.entries()) {
        const turn = index + 1
        const step = 1
        session.append('turn/start', { turn })
        session.append('user/message', {
          id: randomUUID(), role: 'user', source: { kind: 'user' },
          content: [{ type: 'text', text: question }]
        }, { surfaceOp: 'append' })
        session.append('step/start', { turn, step })
        session.append('assistant/message', {
          turn, step, message: {
            id: randomUUID(), role: 'assistant',
            source: { kind: 'model', provider: 'fixture', model: 'offline' },
            content: [{ type: 'text', text: answer }]
          },
          stream: [{ type: 'text-chunks', time0: Date.now(), index: 0, dt: [0], texts: [answer] }]
        }, { surfaceOp: 'append' })
        session.append('step/end', { turn, step })
        session.append('turn/end', { turn, reason: { kind: 'completed' } })
      }
      await ctx.sessions.flush(session)
    } finally { detach() }
  } finally { await data.close() }
  await workspace.attachSession(id)
  await writeFile(resolve(home, 'seed.json'), JSON.stringify({ id, count: turns.length }))
}
