// Renders the promo page frame by frame in headless Chrome and encodes it.
//
//   pnpm render                      wide master + square master, then dist/
//   pnpm render --only wide          just the 16:9 cut
//   pnpm render --stills 2.8,7.5     PNG stills to out/stills/ (for review)
//   pnpm render --stills auto        a still near the end of every caption and beat
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import puppeteer, { type Page } from 'puppeteer-core'
import { createServer } from 'vite'

const promo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(promo, 'out')
const dist = join(promo, 'dist')
const FFMPEG = process.env.FFMPEG ?? (existsSync('/opt/homebrew/bin/ffmpeg') ? '/opt/homebrew/bin/ffmpeg' : 'ffmpeg')
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const FPS = 60

const { values: args } = parseArgs({
  options: {
    only: { type: 'string' },
    stills: { type: 'string' },
    format: { type: 'string', default: 'wide' },
  },
})

if (!existsSync(join(promo, 'public/panel/manifest.json'))) {
  console.error('No panel renders yet: run `pnpm frames` first.')
  process.exit(1)
}
mkdirSync(out, { recursive: true })
mkdirSync(dist, { recursive: true })

const server = await createServer({ root: promo, logLevel: 'error', server: { port: 0 } })
await server.listen()
const base = server.resolvedUrls!.local[0]
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--hide-scrollbars', '--force-color-profile=srgb', '--font-render-hinting=none'],
})

let poster = 0
async function open(format: string): Promise<{ page: Page; duration: number }> {
  const page = await browser.newPage()
  const square = format === 'square'
  await page.setViewport({ width: square ? 1080 : 1920, height: 1080, deviceScaleFactor: 1 })
  await page.goto(`${base}?format=${format}&t=0`, { waitUntil: 'networkidle0' })
  await page.evaluate(() => window.__ready)
  const duration = await page.evaluate(() => window.__duration)
  poster = await page.evaluate(() => window.__poster)
  return { page, duration }
}

function ffmpeg(argv: string[]) {
  return new Promise<void>((ok, fail) => {
    const p = spawn(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...argv], { stdio: 'inherit' })
    p.on('exit', (code) => (code === 0 ? ok() : fail(new Error(`ffmpeg exited ${code}`))))
  })
}

async function frame(page: Page, t: number) {
  await page.evaluate((t) => window.__seek(t), t)
  return page.screenshot({ type: 'png', optimizeForSpeed: true })
}

/** Renders every frame into a near-lossless master. */
async function master(format: string) {
  const { page, duration } = await open(format)
  const file = join(out, `master-${format}.mp4`)
  const enc = spawn(FFMPEG, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(FPS), '-i', '-',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '8', '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', file,
  ], { stdio: ['pipe', 'inherit', 'inherit'] })
  const done = new Promise<void>((ok, fail) => enc.on('exit', (c) => (c === 0 ? ok() : fail(new Error(`ffmpeg exited ${c}`)))))
  const n = Math.round(duration * FPS)
  const started = Date.now()
  for (let i = 0; i < n; i++) {
    const png = await frame(page, i / FPS)
    if (!enc.stdin.write(png)) await new Promise((r) => enc.stdin.once('drain', r))
    if (i % 60 === 0) process.stdout.write(`\r${format}: frame ${i}/${n}`)
  }
  enc.stdin.end()
  await done
  console.log(`\r${format}: ${n} frames in ${((Date.now() - started) / 1000).toFixed(0)} s -> ${file}`)
  await page.close()
  return { file, duration }
}

// Color tags so players don't guess (sRGB page -> BT.709).
const tags = ['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709']
const x264 = (crf: number) => ['-c:v', 'libx264', '-preset', 'veryslow', '-crf', String(crf), '-profile:v', 'high', '-pix_fmt', 'yuv420p', ...tags, '-movflags', '+faststart', '-an']

try {
  if (args.stills) {
    mkdirSync(join(out, 'stills'), { recursive: true })
    const { page } = await open(args.format!)
    console.log(JSON.stringify(await page.evaluate(() => window.__timeline)))
    const times = args.stills === 'auto' ? await page.evaluate(() => window.__stills) : args.stills.split(',').map(Number)
    for (const t of times) {
      const f = join(out, 'stills', `${args.format}-${t.toFixed(2)}.png`)
      writeFileSync(f, await frame(page, t))
      console.log(f)
    }
  } else {
    const formats = args.only ? [args.only] : ['wide', 'square']
    for (const format of formats) {
      const { file } = await master(format)
      if (format === 'wide') {
        await ffmpeg(['-i', file, ...x264(20), join(dist, 'fastlight-promo-1080p.mp4')])
        await ffmpeg(['-i', file, '-vf', 'fps=30,scale=1280:720:flags=lanczos', ...x264(23), join(dist, 'fastlight-promo-720p.mp4')])
        await ffmpeg(['-i', file, '-vf', 'fps=30,scale=1280:720:flags=lanczos', '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '36', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '1', '-pix_fmt', 'yuv420p', ...tags, '-an', join(dist, 'fastlight-promo-720p.webm')])
        await ffmpeg(['-ss', String(poster), '-i', file, '-frames:v', '1', join(dist, 'fastlight-promo-poster.png')])
      } else {
        await ffmpeg(['-i', file, ...x264(20), join(dist, 'fastlight-promo-square.mp4')])
      }
    }
    console.log('\ndist/')
    for (const f of ['fastlight-promo-1080p.mp4', 'fastlight-promo-720p.mp4', 'fastlight-promo-720p.webm', 'fastlight-promo-poster.png', 'fastlight-promo-square.mp4']) {
      const p = join(dist, f)
      if (existsSync(p)) console.log(`  ${f}  ${(statSync(p).size / 1e6).toFixed(2)} MB`)
    }
  }
} finally {
  await browser.close()
  await server.close()
}
