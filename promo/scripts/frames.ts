// Renders the real Fastlight panel for every keystroke of the demo queries
// (`Fastlight --snapshot <dir> --typing`, see Sources/Fastlight/SnapshotTyping.swift)
// into public/panel/, plus a manifest the animation reads. English renders
// everything (and the About and Settings windows); Catalan and Spanish only
// the `l10n-` scenes, into public/panel/ca/ and es/.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const promo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const repo = resolve(promo, '..')
const out = join(promo, 'public/panel')

execFileSync('swift', ['build'], { cwd: repo, stdio: 'inherit' })
const bin = join(execFileSync('swift', ['build', '--show-bin-path'], { cwd: repo }).toString().trim(), 'Fastlight')

rmSync(out, { recursive: true, force: true })

type Frame = { file: string; query: string; w: number; h: number }
const manifest: Record<string, Frame[]> = {}
const windows: Record<string, { file: string; w: number; h: number }> = {}

const size = (path: string) => {
  const png = readFileSync(path)
  return { w: png.readUInt32BE(16), h: png.readUInt32BE(20) }
}

for (const [lang, locale, only] of [['en', 'en_US', ''], ['ca', 'ca_ES', 'l10n'], ['es', 'es_ES', 'l10n']]) {
  const dir = lang === 'en' ? out : join(out, lang)
  mkdirSync(dir, { recursive: true })
  const args = ['--snapshot', dir, '--typing', '--locale', locale, '-AppleLocale', locale, '-AppleLanguages', `(${lang})`]
  if (lang !== 'en') args.push('--language', lang)
  if (only) args.push('--only', only)
  const log = execFileSync(bin, args, { cwd: repo, maxBuffer: 1 << 26 }).toString()
  for (const line of log.split('\n')) {
    const [path, query] = line.split('\t')
    if (!path.endsWith('.png')) continue
    const file = relative(out, path)
    if (query === undefined) {
      // A window: about-dark, settings-dark... (light ones aren't used).
      if (path.endsWith('-dark.png')) windows[file.replace(/-dark\.png$/, '')] = { file, ...size(path) }
      continue
    }
    const scene = file.replace(/-\d+\.png$/, '')
    ;(manifest[scene] ??= []).push({ file, query, ...size(path) })
  }
}
writeFileSync(join(out, 'manifest.json'), JSON.stringify({ scenes: manifest, windows }, null, 1))
console.log(Object.entries(manifest).map(([k, v]) => `${k}: ${v.length} frames`).join('\n'))
console.log(`windows: ${Object.keys(windows).join(', ')}`)
