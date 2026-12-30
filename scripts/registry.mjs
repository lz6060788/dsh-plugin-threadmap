import assert from 'node:assert/strict'
import { appendFile, mkdir, mkdtemp } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { StaleInstall, verifyInstall } from './verify-install.mjs'

const name = 'dsh-plugin-threadmap'
const stable = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/

export function planRelease(info, version, integrity) {
  assert.match(version, stable)
  assert.match(integrity, /^sha512-[A-Za-z0-9+/]{86}==$/)
  if (!info) return 'publish'
  assert.equal(info.name, name)
  const latest = info['dist-tags'].latest
  const previous = info.versions[version]
  if (previous) {
    assert.equal(previous.dist.integrity, integrity, 'The registry already has a different archive for this version')
    assert.equal(latest, version, 'This version is already published and is not latest')
    return 'skip'
  }
  assert.match(latest, stable)
  const parts = version.split('.').map(BigInt)
  const baseline = latest.split('.').map(BigInt)
  const change = parts.findIndex((n, i) => n !== baseline[i])
  assert.ok(change !== -1 && parts[change] > baseline[change], 'Cannot move latest backwards')
  return 'publish'
}

async function readRegistry() {
  const res = await fetch('https://registry.npmjs.org/' + name, {
    headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(15000)
  })
  if (res.status === 404) return null
  if (!res.ok) throw new Error('Registry HTTP ' + res.status)
  return res.json()
}

async function main() {
  const { VERSION, INTEGRITY, GITHUB_OUTPUT } = process.env
  if (process.argv[2] === 'verify') {
    planRelease(null, VERSION, INTEGRITY)
    for (let i = 0; i < 40; i++) {
      if (i) await delay(15000)
      let info
      try { info = await readRegistry() } catch (err) { console.warn(err.message); continue }
      const pkg = info?.versions?.[VERSION]
      if (pkg) assert.equal(pkg.dist.integrity, INTEGRITY)
      if (pkg && info['dist-tags'].latest === VERSION) {
        const build = resolve('build')
        await mkdir(build, { recursive: true })
        const work = await mkdtemp(join(build, 'registry-'))
        // npm install's abbreviated metadata can lag behind the full registry response.
        try {
          await verifyInstall({ consumer: join(work, 'consumer'), name, version: VERSION, integrity: INTEGRITY })
        } catch (err) {
          if (!(err instanceof StaleInstall)) throw err
          console.warn(err.message)
          continue
        }
        console.log('Verified', name, VERSION, 'latest and integrity')
        return
      }
    }
    throw new Error('npm registry verification timed out')
  }
  assert.equal(process.argv[2], 'plan')
  const result = planRelease(await readRegistry(), VERSION, INTEGRITY)
  console.log(name, VERSION, result)
  if (GITHUB_OUTPUT) await appendFile(GITHUB_OUTPUT, 'plan=' + result + '\n')
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main()
