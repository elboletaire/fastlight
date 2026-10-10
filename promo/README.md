# Fastlight promo video

A ~72 s silent promo for Fastlight 0.5.0: the comet mark flies in, ⌥Space is
pressed, and the real panel answers one demo query after another, one
keystroke at a time, a caption per feature:

| Time (s) | What |
|---|---|
| 0–5.9 | Logo, tagline, "Version 0.5.0"; ⌥Space, from anywhere |
| 5.9–8.3 | `term`: Top Hit, Applications, Files |
| 8.3–11.1 | `invoice` and ↓↓: the whole disk, in about a millisecond |
| 11.1–13.3 | `mian.rs`: typos forgiven |
| 13.3–16.1 | `invoice ext:pdf mtime:<30d`: filters |
| 16.1–19.1 | `grep:TODO ext:swift`: matching lines inside files |
| 19.1–21.1 | `1920*1080`: math as the Top Hit |
| 21.1–25.1 | `10 km in mi`, `days until dec 25` |
| 25.1–27.0 | `:tada`: emoji |
| 27.0–31.4 | `github.com`, `web swift concurrency` |
| 31.4–33.8 | `define serendipity` |
| 33.8–36.0 | `full disk access`: a System Settings pane |
| 36.0–38.2 | `sc translate`: Shortcuts (sample ones) |
| 38.2–42.4 | `dark mode`, `restart` and its confirmation |
| 42.4–46.8 | `elena`, `cal `: Contacts, Calendar, Reminders (sample data) |
| 46.8–49.4 | `bc 2*21`: an extension in shell |
| 49.8–55.4 | The About window's search syntax; Settings and the hotkey |
| 55.4–58.6 | The same panel in English, Catalan and Spanish |
| 58.6–61.1 | Private: no account, no network, no telemetry |
| 61.1–66.5 | The fsearch upgrade, with fsearch's own numbers |
| 66.5–71.9 | End card: 0.5.0, `brew install --cask elboletaire/tap/fastlight`, the website |

The times move a little if a scene's frames change: the timeline is laid out
from the queries (`groups` at the top of `src/main.ts`).

The fsearch numbers are from fsearch's README at b88f4e9, "vs the previous
version (76d612f)", which is the one Fastlight 0.4.0 bundles: medians on an M4
Max with 8.3M files. Update them with the next fsearch bump, or drop the beat.

## Output

`pnpm render` writes to `dist/` (not committed):

| File | What |
|---|---|
| `fastlight-promo-1080p.mp4` | 1920×1080, 60 fps, H.264, faststart |
| `fastlight-promo-720p.mp4` / `.webm` | 1280×720, 30 fps, for the website (ends on graphite, so it loops cleanly) |
| `fastlight-promo-square.mp4` | 1080×1080, 60 fps, for social |
| `fastlight-promo-poster.png` | Poster frame (the `grep:` results) |

## Re-render

Needs the Swift toolchain (for the panel renders), Node 24 + pnpm, Google
Chrome and ffmpeg.

```sh
cd promo
pnpm install
pnpm build          # = pnpm frames && pnpm render
```

- `pnpm frames` builds Fastlight and runs
  `Fastlight --snapshot public/panel --typing --locale en_US`, which renders
  the real panel (dark, on transparency) for every prefix of each demo query
  (`Sources/Fastlight/SnapshotTyping.swift`), the About and Settings windows,
  and the `l10n-` scene again with `--language ca` and `--language es`; then
  writes `manifest.json`. Extensions run through the real host with throwaway
  consent and data: Contacts, Calendar and Reminders with `--sample` (made-up
  people and events, never the real stores), Shortcuts from a seeded cache
  (never the user's). Apps and their icons are the ones installed on the
  machine (minus the TV app, whose icon is the Apple logo), so check the
  renders for anything personal. Files are the sample ones in
  `Snapshot.swift`, filtered per keystroke. `--locale` makes the extensions
  format numbers and dates (and name System Settings panes) in that locale
  instead of the machine's. Dates are relative to now, so they change a
  little between renders.
- `pnpm render` opens `index.html` in headless Chrome, steps the timeline frame by
  frame (`window.__seek(t)`, no real-time animation), pipes the frames into
  ffmpeg, writes masters to `out/` and the deliverables to `dist/`.
  `--only wide|square` renders one cut; `--stills 2.8,7.5 [--format square]`
  writes PNG stills to `out/stills/` for review, and `--stills auto` one near
  the end of every caption and beat.
- `pnpm dev` serves the page: add `?t=7.5` to look at one moment, `?play` to
  play it in real time, `&format=square` for the square cut.

The look follows `assets/brand/BRAND.md`: graphite, the comet gradient, Sora
and Inter. The video is silent.
