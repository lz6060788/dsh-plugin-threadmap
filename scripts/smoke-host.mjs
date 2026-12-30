// node scripts/smoke-host.mjs "<DSH installation directory>" --long
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const install = process.argv[2]
if (!install) throw new Error('Pass the installed DSH directory')
const root = fileURLToPath(new URL('../', import.meta.url))
const exe = resolve(install, 'DeepSeek Harness.exe')
const cli = resolve(install, 'resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js')
const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
await mkdir(join(root, '.local'), { recursive: true })
const home = await mkdtemp(join(root, '.local', 'host-'))
console.log('Isolated host', home)
const cwd = join(home, 'library')
await mkdir(cwd)
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  !/^(DSH_|DEEPSEEK_|OPENAI_|ANTHROPIC_|NODE_OPTIONS|ELECTRON_|GH_|GITHUB_|NPM_|NODE_AUTH_TOKEN)/i.test(key)))
Object.assign(env, {
  ELECTRON_RUN_AS_NODE: '1', DSH_HOME: home, THREADMAP_TEST_HOME: home,
  HTTP_PROXY: 'http://127.0.0.1:1', HTTPS_PROXY: 'http://127.0.0.1:1',
  NO_PROXY: 'localhost,127.0.0.1,::1'
})
const launch = args => spawn(exe, ['--expose-internals', cli, ...args],
  { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
const run = args => new Promise((yes, no) => {
  const child = launch(args)
  let out = ''
  child.stdout.on('data', chunk => { out += chunk })
  child.stderr.on('data', chunk => { out += chunk })
  child.on('error', no)
  child.on('close', code => code ? no(new Error(out)) : yes(out.trim()))
})
const fixtureOnly = process.argv.includes('--fixture-only')
const long = process.argv.includes('--long')
const screenshots = process.argv.includes('--screenshots')
const docs = join(root, 'docs', 'images')
if (screenshots) await mkdir(docs, { recursive: true })
if (long) env.THREADMAP_TEST_LONG = '1'
else delete env.THREADMAP_TEST_LONG
assert.equal(await run(['--version']), manifest.engines.dsh)
if (!fixtureOnly) {
  await run(['plugin', '--profile', 'web', 'add', join(root, manifest.name + '-' + manifest.version + '.tgz'),
    '--offline', '--ignore-scripts', '--store-dir', join(home, 'store')])
}
const host = launch(['web', '--patch', join(root, 'test/fixtures/chat.patch.yml'), '--no-open', '--port', '0'])
let browser, page, log = ''
const stop = () => { if (host.exitCode === null) host.kill() }
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, stop)
try {
  const url = await new Promise((yes, no) => {
    const timer = setTimeout(() => no(new Error('DSH host did not become ready')), 45000)
    const output = bytes => {
      log += bytes
      const match = log.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[A-Za-z0-9_-]+/)
      if (match) { clearTimeout(timer); yes(match[0]) }
    }
    host.stdout.on('data', output)
    host.stderr.on('data', output)
    host.on('error', no)
    host.on('exit', code => { clearTimeout(timer); no(new Error('DSH exited: ' + code)) })
  })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1480, height: 940 },
    deviceScaleFactor: screenshots ? 1.5 : 1 })
  page.setDefaultTimeout(12000)
  const origin = new URL(url).origin
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
  page.on('pageerror', error => { log += '\n' + error.stack })
  page.on('console', msg => { if (msg.type() === 'error') log += '\n' + msg.text() })
  await page.goto(url)
  await page.getByRole('button', { name: '继续', exact: true }).first().click({ timeout: 5000 }).catch(() => {})
  const intro = page.getByText('开始使用', { exact: true })
  if (await intro.waitFor({ timeout: 3500 }).then(() => true, () => false)) {
    await page.getByRole('button', { name: '关闭', exact: true }).last().click({ timeout: 2000 }).catch(() => page.keyboard.press('Escape'))
  }
  await page.getByText('社区图书馆设计', { exact: true }).first().click()
  await page.locator('[data-chat-turn="' + (long ? 250 : 10) + '"]').filter({ hasText: '最后总结一下试运营' }).first().waitFor()
  if (!fixtureOnly) {
    const map = page.locator('dsh-threadmap')
    await map.locator('.panel').waitFor()
    const nodes = map.locator('.node')
    const edges = map.locator('.edge')
    await nodes.filter({ hasText: '试运营四周后复盘' }).waitFor()
    await edges.first().waitFor({ state: 'attached' })
    assert.ok(await nodes.count() >= 2)
    assert.ok(await edges.count() >= 1)
    if (screenshots) {
      // Hide the machine-specific workspace path before capturing public images.
      const panel = page.locator('[data-session-panel]:visible')
      for (const button of await panel.locator('[data-section-collapse][aria-expanded="true"]').all()) {
        await button.click()
      }
      await page.mouse.move(0, 0)
      if (await panel.count()) assert.doesNotMatch(await panel.innerText(), /[A-Za-z]:[\\/]/)
      await page.screenshot({ path: join(docs, 'conversation.png'), animations: 'disabled',
        clip: { x: 280, y: 0, width: 1200, height: 940 } })
    }
    await page.screenshot({ path: join(home, 'map.png'), animations: 'disabled' })
    const action = name => map.locator('[data-action="' + name + '"]').click()
    const percent = () => map.locator('.percent').evaluate(el => parseInt(el.textContent, 10))
    const initial = await percent()
    await action('plus')
    assert.ok(await percent() > initial, 'Zoom should enlarge the canvas')
    await action('last')
    const tip = map.getByRole('tooltip')
    await nodes.filter({ hasText: '周三成人读书会' }).hover()
    await tip.filter({ hasText: '晚上七点开始' }).waitFor()
    const point = await map.locator('.edge[aria-label*="周三成人读书会"] .hit').first().evaluate(path => {
      const p = path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(path.getScreenCTM())
      return { x: p.x, y: p.y }
    })
    await page.mouse.move(point.x, point.y)
    await tip.filter({ hasText: '展开' }).waitFor()
    if (screenshots) await map.screenshot({ path: join(docs, 'edge.png'), animations: 'disabled' })
    await page.screenshot({ path: join(home, 'edge.png'), animations: 'disabled' })
    const scroller = page.locator('[data-conversation-scroll]:visible').first()
    const bottom = await scroller.evaluate(el => el.scrollTop)
    assert.ok(bottom > 50, 'Fixture must initially be scrolled to the last turn')
    await action('search')
    const search = map.locator('input')
    if (long) {
      console.log('Before jump', await map.locator('.count').innerText(), 'loaded turns',
        await page.locator('[data-chat-turn]').evaluateAll(rows => new Set(rows.map(row => row.dataset.chatTurn)).size))
      assert.ok(await nodes.count() < 30, 'Long conversations must use a windowed canvas')
      await search.fill('社区图书馆')
      await nodes.filter({ hasText: '如何设计一座社区图书馆' }).click()
      await page.locator('[data-chat-turn="1"] h2').first().waitFor({ state: 'attached', timeout: 30000 })
      if (await map.locator('.pill').isVisible()) await map.locator('.pill').click()
    }
    await search.fill('活动方案')
    const branch = nodes.filter({ hasText: /^活动方案$/ })
    await branch.hover()
    await tip.filter({ hasText: '社区可以在另一侧举办亲子阅读和读书会。' }).waitFor()
    if (screenshots) await map.screenshot({ path: join(docs, 'search.png'), animations: 'disabled' })
    await page.screenshot({ path: join(home, 'topic.png'), animations: 'disabled' })
    await branch.click()
    await page.waitForFunction(() => {
      const heading = [...document.querySelectorAll('[data-chat-turn="1"] h2')]
        .find(el => el.textContent.trim() === '活动方案' && el.getBoundingClientRect().height)
      const port = heading?.closest('[data-conversation-scroll]')
      if (!port) return false
      const offset = heading.getBoundingClientRect().top - port.getBoundingClientRect().top
      return offset >= 0 && offset < 110
    })
    const section = await scroller.evaluate(el => el.scrollTop)
    assert.ok(section > 0 && section < bottom, 'Click must scroll the native chat to the chosen heading')
    if (screenshots) await page.screenshot({ path: join(docs, 'jump.png'),
      clip: { x: 280, y: 0, width: 1200, height: 720 } })
    await page.screenshot({ path: join(home, 'section.png') })
    if (await map.locator('.pill').isVisible()) await map.locator('.pill').click()
    if (!await search.isVisible()) await action('search')
    await search.fill('社区图书馆')
    await nodes.filter({ hasText: '如何设计一座社区图书馆' }).click()
    await page.waitForFunction(() => {
      const prompt = [...document.querySelectorAll('[data-chat-turn="1"]')].find(el =>
        el.textContent.includes('如何设计一座社区图书馆') && el.getBoundingClientRect().height)
      const rect = prompt?.getBoundingClientRect()
      return rect && rect.top > 0 && rect.bottom < window.innerHeight
    })
    assert.ok(await scroller.evaluate(el => el.scrollTop) < section, 'Click must scroll back to the first prompt')
    console.log('Map nodes', await nodes.count(), 'edges', await edges.count())
  }
  await page.screenshot({ path: join(home, 'chat.png') })
  console.log(fixtureOnly ? 'Fixture loaded' : 'Verified packaged DSH conversation map and jump')
} catch (error) {
  await page?.screenshot({ path: join(home, 'failure.png') }).catch(() => {})
  console.error(log.replace(/([?&]token=)[^\s]+/g, '$1[redacted]').slice(-3200))
  throw new Error(String(error.stack ?? error).replace(/([?&]token=)[^\s"]+/g, '$1[redacted]'))
} finally {
  await browser?.close()
  stop()
  await writeFile(join(home, 'host.log'), log.replace(/([?&]token=)[^\s]+/g, '$1[redacted]'))
}
