import fs from 'node:fs'
import { Resvg } from '@resvg/resvg-js'
import { NtExecutable, NtExecutableResource, Resource, Data } from 'resedit'

// Give the transparent menu mark a dark tile for desktop icons and browser tabs.
const mark = fs.readFileSync('assets/icon.svg', 'utf8')
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-16 -16 288 288">
  <rect x="-16" y="-16" width="288" height="288" rx="62" fill="#091621"/>
  ${mark}
</svg>`
export function icon(width) {
  return new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng()
}
export function packageWindows(runtime, output, pkg) {
  const exe = NtExecutable.from(fs.readFileSync(runtime))
  const res = NtExecutableResource.from(exe)
  const group = Resource.IconGroupEntry.fromEntries(res.entries)[0]
  const icons = [16, 24, 32, 48, 64, 128, 256].map((n) => new Data.RawIconItem(icon(n), n, n, 32))
  Resource.IconGroupEntry.replaceIconsForResource(res.entries, group.id, group.lang, icons)
  const version = Resource.VersionInfo.fromEntries(res.entries)[0]
  const [major, minor, patch] = pkg.version.split('.').map(Number)
  version.setFileVersion(major, minor, patch, 0, 1033)
  version.setProductVersion(major, minor, patch, 0, 1033)
  version.setStringValues(
    { lang: 1033, codepage: 1200 },
    {
      ProductName: pkg.productName,
      FileDescription: 'Manticore 3D Cockatrice client',
      InternalName: 'Manticore',
      OriginalFilename: 'Manticore.exe',
      CompanyName: 'Manticore',
    },
  )
  version.outputToResourceEntries(res.entries)
  res.outputResource(exe)
  fs.writeFileSync(output, Buffer.from(exe.generate()))
}
