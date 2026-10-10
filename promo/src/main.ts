// Fastlight 0.5.0 promo. Everything on screen is a pure function of `t`
// (seconds), so headless Chrome can render it frame by frame
// (scripts/render.ts). The panel is the real one, rendered by
// `pnpm frames` for every keystroke of each demo query.
import '@fontsource/sora/600.css'
import '@fontsource/sora/700.css'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/jetbrains-mono/500.css'
import './style.css'
import lockupSvg from '../../assets/brand/logo-lockup-dark.svg?raw'

declare global {
  interface Window {
    __ready: Promise<void>
    __seek: (t: number) => void
    __duration: number
    __timeline: unknown
    /** Review stills (`pnpm render --stills auto`) and the poster frame. */
    __stills: number[]
    __poster: number
  }
}

type Frame = { file: string; query: string; w: number; h: number }
type Win = { file: string; w: number; h: number }
type Manifest = { scenes: Record<string, Frame[]>; windows: Record<string, Win> }

const params = new URLSearchParams(location.search)
const square = params.get('format') === 'square'
if (square) document.documentElement.classList.add('square')
const W = square ? 1080 : 1920
const H = 1080

// ---------------------------------------------------------------- easing

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const lerp = (a: number, b: number, p: number) => a + (b - a) * p
const prog = (t: number, a: number, b: number) => clamp((t - a) / (b - a))
const outCubic = (p: number) => 1 - (1 - p) ** 3
const inCubic = (p: number) => p ** 3
const inOutCubic = (p: number) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2)
const outExpo = (p: number) => (p >= 1 ? 1 : 1 - 2 ** (-10 * p))
const outQuint = (p: number) => 1 - (1 - p) ** 5
const outBack = (p: number, s = 1.7) => 1 + (s + 1) * (p - 1) ** 3 + s * (p - 1) ** 2
/** Fades in over [a, a+fi] and out over [b-fo, b]. */
const window01 = (t: number, a: number, b: number, fi = 0.35, fo = 0.3) =>
  Math.min(outCubic(prog(t, a, a + fi)), 1 - inCubic(prog(t, b - fo, b)))

/** A seeded RNG, so the "human" typing rhythm is the same every render. */
function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32)
}

// --------------------------------------------------------------- timeline

/** One demo query: `beat` is the time between keystrokes. */
type Seg = { scene: string; beat: number; hold?: number }
/** A caption over one or more queries. */
type Group = { title: string; sub?: string; segs: Seg[] }

const groups: Group[] = [
  { title: 'Apps and files, kept apart.', sub: 'Top Hit first, then Applications, then Files.', segs: [{ scene: 'term', beat: 0.12, hold: 1.4 }] },
  { title: 'Your whole disk, as you type.', sub: 'Fuzzy name search in about a millisecond.', segs: [{ scene: 'invoice', beat: 0.09, hold: 0.9 }] },
  { title: 'Typos forgiven.', segs: [{ scene: 'typo', beat: 0.1, hold: 0.9 }] },
  { title: 'Filters, right in the search field.', sub: '<code>ext:</code> <code>in:</code> <code>size:</code> <code>mtime:</code> <code>type:</code> <code>kind:</code> and more', segs: [{ scene: 'filter', beat: 0.05 }] },
  { title: 'Search inside files.', sub: '<code>grep:</code> <code>regex:</code> <code>sym:</code> show the matching line; ↵ opens it there in your editor.', segs: [{ scene: 'grep', beat: 0.055, hold: 1.5 }] },
  { title: 'Math is the Top Hit.', sub: '↵ copies the answer.', segs: [{ scene: 'calc', beat: 0.07, hold: 0.9 }] },
  { title: 'Units and dates, offline.', segs: [{ scene: 'convert-units', beat: 0.06, hold: 0.7 }, { scene: 'convert-days', beat: 0.05, hold: 0.9 }] },
  { title: 'Emoji: type a colon.', sub: '↵ pastes it where you were typing.', segs: [{ scene: 'emoji', beat: 0.1, hold: 0.9 }] },
  { title: 'Open a site, or search the web.', sub: 'Type a domain, or <code>web</code> and anything.', segs: [{ scene: 'web-domain', beat: 0.06, hold: 0.7 }, { scene: 'web-search', beat: 0.045 }] },
  { title: 'Definitions, from the dictionaries in macOS.', segs: [{ scene: 'define', beat: 0.05, hold: 1.0 }] },
  { title: 'Any pane of System Settings.', segs: [{ scene: 'pane-fda', beat: 0.05, hold: 0.9 }] },
  { title: 'Run your Shortcuts.', sub: '<code>sc</code> and a name; what follows is its input.', segs: [{ scene: 'shortcuts', beat: 0.065, hold: 0.9 }] },
  { title: 'Lock, sleep, dark mode…', sub: 'Restart and Shut Down ask for a second ↵.', segs: [{ scene: 'system-dark', beat: 0.07, hold: 0.6 }, { scene: 'system-restart', beat: 0.075 }] },
  { title: 'Contacts, Calendar and Reminders.', sub: 'Read-only, and only once you allow it. (Sample data.)', segs: [
    { scene: 'contacts', beat: 0.1, hold: 1.3 }, { scene: 'calendar', beat: 0.1, hold: 1.3 },
  ] },
  { title: 'Extensions, in any language.', sub: 'A folder, a manifest and a program that speaks JSON lines. This one is shell.', segs: [{ scene: 'bc', beat: 0.09, hold: 1.5 }] },
]

const T = {
  markIn: 0.1, markLand: 1.05, wordIn: 1.7, tagIn: 2.45, verIn: 2.9, introOut: 3.9,
  keysIn: 4.25, press: 4.8, release: 5.05, keysOut: 5.75,
  panelIn: 5.95,
  // Filled in below, once the queries are laid out.
  panelOut: 0, about: 0, settings: 0, l10n: 0, local: 0, fsearch: 0, end: 0, fadeOut: 0, duration: 0,
}

type Key = { t: number; scene: string; i: number }
type Caption = { a: number; b: number; title: string; sub?: string }
const keys: Key[] = []
const captions: Caption[] = []

function layout(manifest: Manifest) {
  let t = T.panelIn
  for (const g of groups) {
    const a = t
    for (const seg of g.segs) {
      const frames = manifest.scenes[seg.scene]
      if (!frames) throw new Error(`no frames for ${seg.scene}`)
      const typed = frames.findIndex((f, i) => i > 0 && f.query === frames[frames.length - 1].query) // first full-query frame
      keys.push({ t, scene: seg.scene, i: 0 })
      const r = rng(seg.scene.length * 7919 + seg.scene.charCodeAt(0))
      let k = t + 0.22
      for (let i = 1; i <= typed; i++) {
        keys.push({ t: k, scene: seg.scene, i })
        k += seg.beat * (0.75 + r() * 0.55)
      }
      // ↓ presses, or the armed Restart: after a short look.
      k += 0.25
      for (let i = typed + 1; i < frames.length; i++) {
        k += 0.38
        keys.push({ t: k, scene: seg.scene, i })
      }
      t = k + (seg.hold ?? 1.1)
    }
    captions.push({ a, b: t, title: g.title, sub: g.sub })
  }
  T.panelOut = t
  T.about = t + 0.45
  T.settings = T.about + 2.9
  T.l10n = T.settings + 2.7
  T.local = T.l10n + 3.2
  T.fsearch = T.local + 2.5
  T.end = T.fsearch + 5.4
  T.fadeOut = T.end + 4.9
  T.duration = T.fadeOut + 0.5
  window.__duration = T.duration
  window.__stills = [2.9, 4.95, ...captions.map((c) => c.b - 0.35), T.about + 2, T.settings + 1.8, T.l10n + 2,
    T.local + 1.6, T.fsearch + 3, T.end + 3.5]
  // The poster: the grep results, settled.
  const grep = captions.find((c) => c.title.startsWith('Search inside'))!
  window.__poster = grep.b - 0.5
  window.__timeline = { T, captions: captions.map((c) => [c.a.toFixed(2), c.b.toFixed(2), c.title]) }
}

// ------------------------------------------------------------------ setup

const $ = (id: string) => document.getElementById(id) as HTMLElement

// Logo: the brand lockup, split into parts we can move.
const lockup = $('lockup')
lockup.innerHTML = lockupSvg
const svg = lockup.querySelector('svg')!
svg.removeAttribute('width')
svg.removeAttribute('height')
const NS = 'http://www.w3.org/2000/svg'
const el = (name: string, attrs: Record<string, string | number> = {}) => {
  const e = document.createElementNS(NS, name)
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v))
  return e
}
const rot = svg.querySelector('g[transform^="rotate"]')!
const trails = el('g')
for (const p of [...rot.querySelectorAll('path')]) trails.appendChild(p)
rot.appendChild(trails)
const sheen = svg.querySelector('path[stroke="#FFFFFF"]')!
const spark = svg.querySelector('path[fill="#FFC81A"]')!
const word = svg.querySelector('path[fill="#F5F3EE"]')!
const mark = el('g')
svg.insertBefore(mark, rot)
// A gold flash behind the spark, for the moment it lands.
const defs = svg.querySelector('defs')!
const flashGrad = el('radialGradient', { id: 'flash' })
flashGrad.append(el('stop', { offset: 0, 'stop-color': '#FFE27A', 'stop-opacity': 1 }), el('stop', { offset: 0.35, 'stop-color': '#FFC81A', 'stop-opacity': 0.55 }), el('stop', { offset: 1, 'stop-color': '#FF9A3D', 'stop-opacity': 0 }))
defs.appendChild(flashGrad)
const flash = el('circle', { cx: 66.21, cy: 19.28, r: 14, fill: 'url(#flash)' })
mark.append(rot, sheen, flash, spark)
// The wordmark eases out of the mark.
const wordMove = el('g')
svg.appendChild(wordMove)
wordMove.appendChild(word)

const VB = { x: 5.261, w: 254.475 }
const markCenter = 43.75

// Grain: static, seeded, so it dithers the glow without costing bitrate.
{
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  const img = g.createImageData(256, 256)
  const r = rng(42)
  for (let i = 0; i < img.data.length; i += 4) {
    const v = r() * 255
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v
    img.data[i + 3] = 255
  }
  g.putImageData(img, 0, 0)
  $('grain').style.backgroundImage = `url(${c.toDataURL()})`
}

// Panel: every keystroke's render, stacked; one is shown at a time.
const panel = $('panel')
const S = square ? 0.7 : 0.9 // display scale of the 2x renders
const PW = 1536 * S
const MARGIN = 44 * 2 * S // transparent margin around the panel in the renders
const capY = square ? 64 : 52
const panelTop = (square ? 236 : 196) - MARGIN // where the visible bar starts
const BAR = (44 + 52 + 4) * 2 * S // where the bar ends and the card starts, in display px
panel.style.setProperty('--pw', `${PW}px`)
panel.style.left = `${(W - PW) / 2}px`
panel.style.top = `${panelTop}px`

const frames = new Map<string, Frame>()
const imgs = new Map<string, HTMLImageElement>()
const id = (scene: string, i: number) => `${scene}-${String(i).padStart(2, '0')}`
let capEls: HTMLElement[] = []

const load = (img: HTMLImageElement, src: string) => {
  img.src = src
  return img.decode()
}

window.__ready = (async () => {
  const manifest: Manifest = await (await fetch('/panel/manifest.json')).json()
  layout(manifest)
  const loads: Promise<void>[] = []
  for (const [scene, list] of Object.entries(manifest.scenes)) {
    if (scene.includes('l10n')) continue
    list.forEach((f, i) => {
      frames.set(id(scene, i), f)
      const img = new Image()
      panel.appendChild(img)
      imgs.set(id(scene, i), img)
      loads.push(load(img, `/panel/${f.file}`))
    })
  }
  // Captions
  capEls = captions.map((c) => {
    const d = document.createElement('div')
    d.className = 'caption'
    d.style.top = `${capY}px`
    const h = document.createElement('p')
    h.className = 'title'
    h.textContent = c.title
    d.appendChild(h)
    if (c.sub) {
      const s = document.createElement('p')
      s.className = 'csub'
      s.innerHTML = c.sub
      d.appendChild(s)
    }
    $('captions').appendChild(d)
    return d
  })
  // Windows: About (without its header, whose version is the source tree's)
  // and Settings.
  for (const [elId, key, crop] of [['win-about', 'about', 250], ['win-settings', 'settings', 0]] as const) {
    const w = manifest.windows[key]
    const sec = $(elId)
    const scale = elId === 'win-about' ? (square ? 0.58 : 0.66) : (square ? 0.9 : 1)
    const box = sec.querySelector<HTMLElement>('.crop')!
    const img = box.querySelector('img')!
    box.style.width = `${w.w * scale}px`
    box.style.height = `${(w.h - crop) * scale}px`
    img.style.width = `${w.w * scale}px`
    img.style.marginTop = `${-crop * scale}px`
    loads.push(load(img, `/panel/${w.file}`))
    const cap = document.createElement('div')
    cap.className = 'caption static'
    cap.innerHTML = elId === 'win-about'
      ? '<p class="title">The whole search syntax, in About.</p>'
      : '<p class="title">Your shortcut, your way.</p><p class="csub">Pick any hotkey, or take over ⌘Space from Spotlight.</p>'
    sec.prepend(cap)
  }
  // Translations: the same panel in each language.
  const l10n = $('l10n')
  l10n.innerHTML = '<div class="caption static"><p class="title">Also in Catalan and Spanish.</p><p class="csub">What you type stays the same: keywords, units and filters work in every language.</p></div>'
  for (const [lang, label] of [['', 'English'], ['ca/', 'Català'], ['es/', 'Español']]) {
    const f = manifest.scenes[`${lang}l10n-days`][0]
    const row = document.createElement('div')
    row.className = 'lrow'
    const tag = document.createElement('span')
    tag.className = 'lang'
    tag.textContent = label
    const img = new Image()
    img.style.width = `${f.w * (square ? 0.6 : 0.62)}px`
    row.append(tag, img)
    l10n.appendChild(row)
    loads.push(load(img, `/panel/${f.file}`))
  }
  await Promise.all(loads)
  await document.fonts.ready
  await Promise.all(['600 10px Sora', '700 10px Sora', '400 10px Inter', '500 10px Inter', '500 10px "JetBrains Mono"'].map((f) => document.fonts.load(f, 'Fa1⌥→')))
})()

// ------------------------------------------------------------------- seek

// A "No results" card (436 px tall) is only there because the sample disk
// has so few files: a real one would have some. Those keystrokes show the
// bar alone, as while results are on their way.
const hasCard = (f: Frame) => f.h > 440
const mask = (barAlpha: number, cardAlpha: number) =>
  `linear-gradient(to bottom, rgba(0,0,0,${barAlpha}) ${BAR - 6}px, rgba(0,0,0,${cardAlpha}) ${BAR + 2}px)`

let shown: HTMLImageElement[] = []
function showPanel(t: number) {
  for (const img of shown) {
    img.style.display = 'none'
    img.style.maskImage = ''
  }
  shown = []
  let k = -1
  for (let i = 0; i < keys.length; i++) if (keys[i].t <= t) k = i
  if (k < 0) return
  const cur = keys[k]
  const curImg = imgs.get(id(cur.scene, cur.i))
  if (!curImg) return
  curImg.style.display = 'block'
  shown.push(curImg)
  const curFrame = frames.get(id(cur.scene, cur.i))!
  if (!hasCard(curFrame)) curImg.style.maskImage = mask(1, 0)
  // SwiftUI fades the results card in and out over 0.12 s; the bar doesn't change.
  const prev = keys[k - 1]
  const p = outCubic(prog(t, cur.t, cur.t + 0.12))
  if (prev && p < 1) {
    const a = frames.get(id(prev.scene, prev.i))!
    const b = frames.get(id(cur.scene, cur.i))!
    if (hasCard(b) && !hasCard(a)) curImg.style.maskImage = mask(1, p)
    if (!hasCard(b) && hasCard(a)) {
      const prevImg = imgs.get(id(prev.scene, prev.i))!
      prevImg.style.display = 'block'
      prevImg.style.maskImage = mask(0, 1 - p)
      shown.push(prevImg)
    }
  }
}

/** Fades a section in over [a, ...] and out before b, rising as it comes. */
function beat(e: HTMLElement, t: number, a: number, b: number, center = true) {
  const o = window01(t, a, b, 0.5, 0.35)
  e.style.opacity = String(o)
  e.style.visibility = o > 0 ? 'visible' : 'hidden'
  const rise = lerp(24, 0, outCubic(prog(t, a, a + 0.7)))
  e.style.transform = `${center ? 'translateY(-50%) ' : ''}translateY(${rise - 12 * inCubic(prog(t, b - 0.35, b))}px)`
}

/** Children of `e` land one after another from `a`. */
function stagger(e: HTMLElement, t: number, a: number, step: number, sel = ':scope > *') {
  e.querySelectorAll<HTMLElement>(sel).forEach((c, i) => {
    const s = a + i * step
    const p = outCubic(prog(t, s, s + 0.6))
    c.style.opacity = String(p)
    c.style.transform = `translateY(${lerp(16, 0, p)}px)`
  })
}

function seek(t: number) {
  const k = 150 / 69.981 * (square ? 0.8 : 1) // svg px per unit
  // ---- lighting
  const glow = $('glow')
  let gx = W / 2, gy = H / 2, gs = 1, go = outCubic(prog(t, 0, 1.4)) * 0.85
  const land = prog(t, T.markLand, T.markLand + 1.2)
  go += 0.35 * (land > 0 ? (1 - land) ** 2 : 0)
  const press = prog(t, T.press, T.press + 0.9)
  go += 0.25 * (press > 0 ? (1 - press) ** 2 : 0)
  // Drift to sit behind the panel while it's up, then back to centre.
  const toPanel = inOutCubic(prog(t, T.keysOut - 0.2, T.panelIn + 0.8)) - inOutCubic(prog(t, T.panelOut - 0.2, T.about + 0.4))
  gy = lerp(gy, H * 0.45, toPanel)
  gs = lerp(gs, 1.25, toPanel)
  gx += Math.sin(t * 0.35) * 40
  gy += Math.cos(t * 0.27) * 25
  const toFs = inOutCubic(prog(t, T.fsearch - 0.4, T.fsearch + 0.8)) - inOutCubic(prog(t, T.end - 0.4, T.end + 0.4))
  go += 0.15 * toFs
  const toEnd = inOutCubic(prog(t, T.end - 0.4, T.end + 0.8))
  gy = lerp(gy, H / 2 - (square ? 140 : 170), toEnd)
  glow.style.transform = `translate(${gx}px, ${gy}px) scale(${gs * (square ? 0.8 : 1)})`
  glow.style.opacity = String(go)
  $('glow-warm').style.opacity = String(outCubic(prog(t, 0.4, 2)))

  // ---- logo
  const markP = outExpo(prog(t, T.markIn, T.markLand + 0.3))
  const D = 240
  const dx = -D * Math.cos(Math.PI / 6) * (1 - markP)
  const dy = D * Math.sin(Math.PI / 6) * (1 - markP)
  mark.setAttribute('transform', `translate(${dx} ${dy})`)
  mark.setAttribute('opacity', String(outCubic(prog(t, T.markIn, T.markIn + 0.3))))
  const stretch = lerp(3.4, 1, outQuint(prog(t, T.markIn, T.markLand + 0.45)))
  trails.setAttribute('transform', `translate(40 0) scale(${stretch} 1) translate(-40 0)`)

  const early = t < T.panelIn
  const sparkAt = early ? T.markLand - 0.05 : T.end + 0.55
  const sp = prog(t, sparkAt, sparkAt + 0.5)
  const ss = early ? (sp > 0 ? outBack(sp, 2.2) : 0) : 1 + 0.35 * Math.sin(Math.PI * clamp(sp * 1.2))
  spark.setAttribute('transform', `translate(66.21 19.28) rotate(${(1 - outCubic(sp)) * -120}) scale(${ss}) translate(-66.21 -19.28)`)
  const fp = prog(t, sparkAt, sparkAt + 0.7)
  flash.setAttribute('opacity', String(fp > 0 ? Math.sin(Math.PI * fp) ** 1.5 * 0.9 : 0))
  flash.setAttribute('transform', `translate(66.21 19.28) scale(${lerp(0.3, 2.4, outCubic(fp))}) translate(-66.21 -19.28)`)

  const wordP = inOutCubic(prog(t, T.wordIn, T.wordIn + 0.85))
  const lockShift = (VB.x + VB.w / 2 - markCenter) * k
  wordMove.setAttribute('transform', `translate(${lerp(-14, 0, outCubic(prog(t, T.wordIn + 0.15, T.wordIn + 1.0)))} 0)`)
  word.setAttribute('opacity', String(outCubic(prog(t, T.wordIn + 0.15, T.wordIn + 0.75))))

  const introOut = inCubic(prog(t, T.introOut, T.introOut + 0.45))
  const endIn = outCubic(prog(t, T.end, T.end + 0.8))
  const endY = square ? -190 : -215
  let lx: number, ly: number, lo: number, ls: number
  if (early) {
    lx = lockShift * (1 - wordP)
    ly = lerp(-60, -60 - 30, introOut)
    lo = 1 - introOut
    ls = lerp(1, 0.97, introOut)
  } else {
    lx = 0
    ly = endY + lerp(24, 0, endIn)
    lo = endIn
    ls = 1
  }
  lockup.style.transform = `translate(-50%, -50%) translate(${lx}px, ${ly}px) scale(${ls})`
  lockup.style.opacity = String(lo)
  const tag = $('tagline')
  const tagP = outCubic(prog(t, T.tagIn, T.tagIn + 0.6))
  tag.style.opacity = String(tagP * (1 - introOut))
  tag.style.transform = `translateY(${lerp(16, 0, tagP) - 30 * introOut - 60}px)`
  const ver = $('version')
  const verP = outCubic(prog(t, T.verIn, T.verIn + 0.6))
  ver.style.opacity = String(verP * (1 - introOut))
  ver.style.transform = `translateY(${lerp(16, 0, verP) - 30 * introOut - 60}px)`

  // ---- keys
  const keysEl = $('keys')
  const kin = outCubic(prog(t, T.keysIn, T.keysIn + 0.4))
  const kout = inCubic(prog(t, T.keysOut, T.keysOut + 0.25))
  keysEl.style.opacity = String(kin * (1 - kout))
  keysEl.style.transform = `translateY(${lerp(30, 0, kin) + 20 * kout}px) scale(${(square ? 0.72 : 1) * lerp(1, 0.94, kout)})`
  keysEl.querySelectorAll<HTMLElement>('.key').forEach((c, i) => {
    const down = T.press + i * 0.09
    const pd = outCubic(prog(t, down, down + 0.07)) * (1 - outCubic(prog(t, T.release + i * 0.03, T.release + i * 0.03 + 0.12)))
    c.style.setProperty('--press', `${pd * 7}px`)
    c.style.setProperty('--depth', `${9 - pd * 7}px`)
    c.style.setProperty('--lit', String(pd * 0.9 + 0.5 * (prog(t, down, down + 0.6) > 0 ? (1 - prog(t, down, down + 0.6)) ** 2 : 0) * (t > down ? 1 : 0)))
  })
  const kc = $('keys-caption')
  const kcp = outCubic(prog(t, T.keysIn + 0.25, T.keysIn + 0.75))
  kc.style.opacity = String(kcp * (1 - kout))
  kc.style.transform = `translateY(${lerp(14, 0, kcp) + 20 * kout}px)`

  // ---- panel
  showPanel(t)
  const pin = outCubic(prog(t, T.panelIn, T.panelIn + 0.28))
  const pout = inCubic(prog(t, T.panelOut, T.panelOut + 0.45))
  panel.style.opacity = String(pin * (1 - pout))
  panel.style.visibility = pin * (1 - pout) > 0 ? 'visible' : 'hidden'
  panel.style.transform = `scale(${lerp(0.965, 1, pin) * lerp(1, 0.97, pout)}) translateY(${-20 * pout}px)`
  captions.forEach((c, i) => {
    const o = window01(t, c.a, c.b, 0.4, 0.25)
    capEls[i].style.opacity = String(o)
    capEls[i].style.visibility = o > 0 ? 'visible' : 'hidden'
    capEls[i].style.transform = `translateY(${lerp(14, 0, outCubic(prog(t, c.a, c.a + 0.5)))}px)`
    const sub = capEls[i].querySelector<HTMLElement>('.csub')
    if (sub) sub.style.opacity = String(outCubic(prog(t, c.a + 0.25, c.a + 0.75)))
  })

  // ---- windows, translations, beats
  beat($('win-about'), t, T.about, T.settings - 0.05, false)
  beat($('win-settings'), t, T.settings, T.l10n - 0.05, false)
  beat($('l10n'), t, T.l10n, T.local - 0.05, false)
  stagger($('l10n'), t, T.l10n + 0.25, 0.22, '.lrow')
  beat($('beat-local'), t, T.local, T.fsearch - 0.05)
  stagger($('beat-local'), t, T.local + 0.35, 0.3, '.sub')
  beat($('beat-fsearch'), t, T.fsearch, T.end - 0.05)
  stagger($('beat-fsearch'), t, T.fsearch + 0.2, 0.25, ':scope > .head, :scope > .rows > .row, :scope > .note')
  // The new numbers count down from the old ones.
  $('beat-fsearch').querySelectorAll<HTMLElement>('.row').forEach((row, i) => {
    const s = T.fsearch + 0.7 + i * 0.25
    row.style.setProperty('--strike', String(outCubic(prog(t, s + 0.35, s + 0.75))))
  })

  // ---- end card
  const end = $('end')
  end.style.opacity = '1'
  end.style.top = `${H / 2 + (square ? -60 : -75)}px`
  stagger(end, t, T.end + 0.35, 0.22)

  $('fade').style.opacity = String(inOutCubic(prog(t, T.fadeOut, T.duration)))
}
window.__seek = seek

// ?t=7.5 shows one moment; ?play plays in real time.
window.__ready.then(() => {
  if (params.has('play')) {
    const t0 = performance.now()
    const tick = () => {
      seek(((performance.now() - t0) / 1000) % T.duration)
      requestAnimationFrame(tick)
    }
    tick()
  } else seek(Number(params.get('t') ?? 2.8))
})
