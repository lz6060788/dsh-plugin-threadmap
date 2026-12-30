import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { appendFile, copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runInNewContext } from 'node:vm'

const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'))
const repo = 'lz6060788/dsh-plugin-threadmap'
const registry = 'https://registry.npmjs.org/'
assert.equal(pkg.name, 'dsh-plugin-threadmap')
assert.equal(pkg.version, lock.version)
assert.equal(pkg.version, lock.packages[''].version)
assert.equal(pkg.repository.url, 'git+https://github.com/' + repo + '.git')
assert.deepEqual(pkg.publishConfig, { registry, access: 'public' })
assert.match(pkg.version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/)
if (process.env.GITHUB_REF_TYPE === 'tag') {
  assert.equal(process.env.GITHUB_REF_NAME, 'v' + pkg.version)
  execFileSync('git', ['merge-base', '--is-ancestor', 'HEAD', 'origin/main'])
}

// Stage only runtime files. Absolute URLs keep the screenshots usable on npm.
const build = resolve('build')
await mkdir(build, { recursive: true })
const work = await mkdtemp(join(build, 'verify-'))
const stage = join(work, 'package')
const files = ['src/host.js', 'dist/client.js', 'cordis.patch.yml', 'locale/en.json', 'locale/zh.json']
for (const file of files) {
  await mkdir(dirname(join(stage, file)), { recursive: true })
  await copyFile(file, join(stage, file))
}
const readme = await readFile('README.md', 'utf8')
const images = [...readme.matchAll(/!\[[^\]]*\]\((docs\/images\/[^)]+\.png)\)/g)]
assert.equal(images.length, 4)
for (const [, file] of images) {
  const bytes = await readFile(file)
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
}
await writeFile(join(stage, 'README.md'), readme
  .replaceAll('](docs/images/', '](https://raw.githubusercontent.com/' + repo + '/main/docs/images/')
  .replace('](docs/publishing.md)', '](https://github.com/' + repo + '/blob/main/docs/publishing.md)'))
const { scripts, devDependencies, ...runtime } = pkg
await writeFile(join(stage, 'package.json'), JSON.stringify(runtime, null, 2) + '\n')

function npm(cwd, ...args) {
  return execFileSync(process.execPath, [process.env.npm_execpath, ...args,
    '--offline', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd, encoding: 'utf8' })
}
const [packed] = JSON.parse(npm(stage, 'pack', '--pack-destination', build, '--json'))
assert.deepEqual(packed.files.map(f => f.path).sort(), [...files, 'package.json', 'README.md'].sort())
const tarball = join(build, packed.filename)
const integrity = 'sha512-' + createHash('sha512').update(await readFile(tarball)).digest('base64')
assert.equal(packed.integrity, integrity)

// Install from the archive into a new consumer with networking disabled.
const consumer = join(work, 'consumer')
await mkdir(consumer)
await writeFile(join(consumer, 'package.json'), '{"private":true}')
npm(consumer, 'install', '--no-save', tarball)
const installed = join(consumer, 'node_modules', pkg.name)
const host = await import(pathToFileURL(join(installed, runtime.main)))
assert.equal(host.name, pkg.name)
assert.equal(typeof host.apply, 'function')
const source = await readFile(join(installed, runtime.exports['./client']), 'utf8')
let registration
runInNewContext(source, { window: { __ModuleLoader__: { load: mod => { registration = mod } } } }, { timeout: 3000 })
assert.equal(registration.id, pkg.name)
const plugin = registration.factory()
assert.equal(typeof plugin.apply, 'function')
assert.deepEqual(Array.from(plugin.inject), ['sessions', 'uiConversation'])
console.log(packed.filename, integrity)
if (process.env.GITHUB_OUTPUT) {
  await appendFile(process.env.GITHUB_OUTPUT, `version=${pkg.version}\nintegrity=${integrity}\narchive=build/${packed.filename}\n`)
}
