import { build } from 'esbuild'
import { icon } from './windows.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const WEB_CSP = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self'",
  "img-src 'self' data: blob: https://cards.scryfall.io",
  "font-src 'self'",
  "media-src 'self'",
  "connect-src 'self' wss: ws: https://cards.scryfall.io https://api.scryfall.com https://archidekt.com https://raw.githubusercontent.com https://gist.githubusercontent.com",
].join('; ')

export async function buildWeb(outDir = 'dist-web') {
  fs.mkdirSync(outDir, { recursive: true })
  fs.writeFileSync(path.join(outDir, '.nojekyll'), '')
  fs.writeFileSync(path.join(outDir, 'icon.png'), icon(256))

  await build({
    entryPoints: ['src/web/entry.js'],
    outfile: path.join(outDir, 'scene.js'),
    bundle: true,
    minify: true,
    format: 'iife',
    target: 'es2022',
    legalComments: 'eof',
  })

  const rawHtml = fs.readFileSync('src/index.html', 'utf8')
  const cspRe = /<meta\s+http-equiv="Content-Security-Policy"\s+content="[^"]*"\s*\/>/i
  if (!cspRe.test(rawHtml)) {
    throw new Error('Could not locate Content-Security-Policy meta tag in src/index.html')
  }
  const webHtml = rawHtml
    .replace(cspRe, `<meta http-equiv="Content-Security-Policy" content="${WEB_CSP}" />`)
    .replace(
      '<title>Manticore</title>',
      '<title>Manticore</title>\n    <link rel="icon" type="image/png" href="icon.png" />',
    )
  fs.writeFileSync(path.join(outDir, 'index.html'), webHtml, 'utf8')
  fs.copyFileSync('src/style.css', path.join(outDir, 'style.css'))

  for (const name of ['board', 'portraits', 'atlas', 'seats', 'menu-portrait']) {
    fs.copyFileSync('assets/' + name + '.webp', path.join(outDir, name + '.webp'))
  }
  fs.cpSync('assets/sfx', path.join(outDir, 'sfx'), { recursive: true })
  fs.cpSync('assets/music', path.join(outDir, 'music'), { recursive: true })
  for (const [family, file] of [
    ['@fontsource/cinzel', 'cinzel-latin-600-normal'],
    ['@fontsource-variable/dm-sans', 'dm-sans-latin-wght-normal'],
  ]) {
    fs.copyFileSync(
      'node_modules/' + family + '/files/' + file + '.woff2',
      path.join(outDir, file + '.woff2'),
    )
  }
  for (const dep of ['three', 'lucide', '@fontsource/cinzel', '@fontsource-variable/dm-sans']) {
    fs.copyFileSync(
      'node_modules/' + dep + '/LICENSE',
      path.join(outDir, dep.split('/').pop() + '-LICENSE.txt'),
    )
  }
  return path.resolve(outDir)
}

const isMain =
  process.argv[1] &&
  fs.existsSync(process.argv[1]) &&
  fs.realpathSync.native(process.argv[1]) === fs.realpathSync.native(fileURLToPath(import.meta.url))
if (isMain) {
  const dir = await buildWeb('dist-web')
  console.log('Built web bundle in ' + dir)
}
