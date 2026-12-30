import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runInNewContext } from 'node:vm'

export class StaleInstall extends Error {}

export function checkEntry(entry, version, integrity) {
  assert.ok(entry?.version, 'Missing package in the consumer lockfile')
  if (entry.version !== version) {
    throw new StaleInstall('Installed ' + entry.version + ' while waiting for ' + version)
  }
  assert.equal(entry.integrity, integrity)
}

export async function verifyInstall({ consumer, name, version, integrity, tarball }) {
  await mkdir(consumer)
  await writeFile(join(consumer, 'package.json'), '{"private":true}')
  const source = tarball
    ? ['--offline', tarball]
    : [name + '@latest', '--registry=https://registry.npmjs.org/', '--cache=./cache', '--prefer-online']
  execFileSync(process.execPath, [process.env.npm_execpath, 'install', ...source,
    '--ignore-scripts', '--no-audit', '--no-fund', '--package-lock=true', '--save-exact'], { cwd: consumer })
  const lock = JSON.parse(await readFile(join(consumer, 'package-lock.json'), 'utf8'))
  checkEntry(lock.packages['node_modules/' + name], version, integrity)

  const dir = join(consumer, 'node_modules', name)
  const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'))
  assert.equal(pkg.name, name)
  assert.equal(pkg.version, version)
  assert.equal(pkg.scripts, undefined)
  assert.equal(pkg.devDependencies, undefined)
  const patch = await readFile(join(dir, pkg.dsh.bundle.patch), 'utf8')
  assert.match(patch, /^\s*name: dsh-plugin-threadmap\s*$/m)
  for (const locale of ['zh', 'en']) {
    const data = JSON.parse(await readFile(join(dir, 'locale', locale + '.json'), 'utf8'))
    assert.ok(data.meta.title && data.meta.description)
  }
  const host = await import(pathToFileURL(join(dir, pkg.main)))
  assert.equal(host.name, name)
  assert.equal(typeof host.apply, 'function')
  const client = await readFile(join(dir, pkg.exports['./client']), 'utf8')
  let registration
  runInNewContext(client, { window: { __ModuleLoader__: { load: mod => { registration = mod } } } }, { timeout: 3000 })
  assert.equal(registration.id, name)
  const plugin = registration.factory()
  assert.equal(typeof plugin.apply, 'function')
  assert.deepEqual(Array.from(plugin.inject), ['sessions', 'uiConversation'])
  console.log('Verified clean install of', name, version, 'including host, client, patch and locales')
}
