import { build } from 'esbuild'
import { icon, packageWindows } from './windows.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const pkg = JSON.parse(fs.readFileSync('package.json'))
fs.mkdirSync('dist', { recursive: true })
fs.writeFileSync('dist/icon.png', icon(256))
fs.copyFileSync('assets/icon.svg', 'dist/icon.svg')
await build({
  entryPoints: ['src/entry.js'],
  outfile: 'dist/scene.js',
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'chrome140',
  legalComments: 'eof',
})
for (const file of ['index.html', 'style.css']) fs.copyFileSync('src/' + file, 'dist/' + file)
for (const name of ['board', 'portraits', 'atlas', 'seats', 'menu-portrait'])
  fs.copyFileSync('assets/' + name + '.webp', 'dist/' + name + '.webp')
fs.cpSync('assets/playmats', 'dist/playmats', { recursive: true })
fs.cpSync('assets/sfx', 'dist/sfx', { recursive: true })
fs.cpSync('assets/music', 'dist/music', { recursive: true })
for (const [family, file] of [
  ['@fontsource/cinzel', 'cinzel-latin-600-normal'],
  ['@fontsource-variable/dm-sans', 'dm-sans-latin-wght-normal'],
]) {
  fs.copyFileSync('node_modules/' + family + '/files/' + file + '.woff2', 'dist/' + file + '.woff2')
}
for (const dep of ['three', 'lucide', 'uqr', '@fontsource/cinzel', '@fontsource-variable/dm-sans']) {
  fs.copyFileSync('node_modules/' + dep + '/LICENSE', 'dist/' + dep.split('/').pop() + '-LICENSE.txt')
}
if (process.argv.includes('--package')) {
  const root = process.env.TRICE_BUILDS || (fs.existsSync('D:/3dtrice') ? 'D:/3dtrice/builds' : 'builds')
  const dest = path.resolve(root, 'Manticore-' + pkg.version)
  const runtime = path.dirname(require('electron'))
  const folder = path.join(dest, 'resources', 'app')
  if (!fs.existsSync(path.join(dest, 'Manticore.exe'))) {
    fs.cpSync(runtime, dest, {
      recursive: true,
      filter: (file) => !file.endsWith('default_app.asar') && !file.endsWith('electron.exe'),
    })
    packageWindows(path.join(runtime, 'electron.exe'), path.join(dest, 'Manticore.exe'), pkg)
  }
  for (const file of ['app', 'dist', 'package.json', 'README.md', 'ART.md'])
    fs.cpSync(file, path.join(folder, file), { recursive: true })
  console.log(path.join(dest, 'Manticore.exe'))
}
