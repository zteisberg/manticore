import { build } from 'esbuild'
import { icon } from './windows.mjs'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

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
  fs.copyFileSync('assets/icon.svg', path.join(outDir, 'icon.svg'))

  await build({
    entryPoints: ['src/web/entry.js'],
    outfile: path.join(outDir, 'scene.js'),
    bundle: true,
    minify: true,
    format: 'iife',
    target: 'es2022',
    legalComments: 'eof',
  })

  fs.copyFileSync('src/style.css', path.join(outDir, 'style.css'))
  const hashFile = (filePath) =>
    crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex').slice(0, 8)
  const cssHash = hashFile(path.join(outDir, 'style.css'))
  const jsHash = hashFile(path.join(outDir, 'scene.js'))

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
    .replace('href="style.css"', `href="style.css?v=${cssHash}"`)
    .replace('src="scene.js"', `src="scene.js?v=${jsHash}"`)
  fs.writeFileSync(path.join(outDir, 'index.html'), webHtml, 'utf8')

  for (const name of ['board', 'portraits', 'atlas', 'seats', 'menu-portrait']) {
    fs.copyFileSync('assets/' + name + '.webp', path.join(outDir, name + '.webp'))
  }
  fs.cpSync('assets/playmats', path.join(outDir, 'playmats'), { recursive: true })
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
  for (const dep of ['three', 'lucide', 'uqr', '@fontsource/cinzel', '@fontsource-variable/dm-sans']) {
    fs.copyFileSync(
      'node_modules/' + dep + '/LICENSE',
      path.join(outDir, dep.split('/').pop() + '-LICENSE.txt'),
    )
  }
  return path.resolve(outDir)
}

if (import.meta.main) {
  const dir = await buildWeb('dist-web')
  console.log('Built web bundle in ' + dir)
}
