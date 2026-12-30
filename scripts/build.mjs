import { build } from 'esbuild'
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'

const base = { bundle: true, minify: true, target: 'es2022', loader: { '.css': 'text' } }
await build({
  ...base, entryPoints: ['src/client.js'], format: 'cjs', outfile: 'dist/client.js',
  banner: { js: 'window.__ModuleLoader__.load({id:"dsh-plugin-threadmap",factory(require){const module={exports:{}};const exports=module.exports;' },
  footer: { js: 'return module.exports;}});' }
})

if (existsSync('demo/index.html')) {
  const { outputFiles } = await build({ ...base, entryPoints: ['demo/demo.js'], format: 'iife', write: false })
  const css = await readFile('demo/demo.css', 'utf8')
  const html = await readFile('demo/index.html', 'utf8')
  await writeFile('preview.html', html.replace('<!--STYLE-->', () => '<style>' + css + '</style>')
    .replace('<!--SCRIPT-->', () => '<script>' + outputFiles[0].text + '</script>'))
}
