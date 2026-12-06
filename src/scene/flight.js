// The flight: one fixed canvas that the page's scroll position drives.
//
//   s = 0  hero: the rail in orbit, a rocket loaded
//   s = 1  the problem: the camera eases the rail to the right
//   s = 2  how it works: power, storage, rail, release light up in turn as you scroll
//   2.6 .. 2.85  the rail fires; the camera follows the rocket; Earth falls away
//   s = 3.. 7  the rocket cruises past the Moon, Mars, Jupiter, Saturn, Neptune
//
// Performance: planets, glow and Earth's gradient are built once per resize; particles live in
// fixed pools; colours are resolved to strings once; alpha goes through globalAlpha; the loop
// renders only when something changed, drops to 30fps when idle and stops when hidden.

const TAU = Math.PI * 2
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
const lerp = (a, b, t) => a + (b - a) * t
const smooth = (t) => t * t * (3 - 2 * t)
const seg = (s, a, b) => clamp((s - a) / (b - a), 0, 1)
const easeOut3 = (t) => 1 - (1 - t) * (1 - t) * (1 - t)

export const PARTS_AT = 2.0
export const PART_LEN = 0.1
export const FIRE_START = 2.42
export const FIRE_END = 2.62
const CRUISE_AT = 2.88

const BODIES = [
  { stage: 3, kind: 'moon', r: 0.13 },
  { stage: 4, kind: 'mars', r: 0.15 },
  { stage: 5, kind: 'jupiter', r: 0.3 },
  { stage: 6, kind: 'saturn', r: 0.14 },
  { stage: 7, kind: 'neptune', r: 0.15 },
]

const COLOR_KEYS = [
  'paper', 'ink', 'ink-2', 'muted', 'accent', 'hot', 'steel', 'steel-dark', 'sky', 'earth-day', 'earth-night', 'panel',
  'moon', 'moon-dark', 'mars', 'mars-2', 'jupiter', 'jupiter-2', 'jupiter-spot', 'saturn', 'saturn-ring', 'neptune', 'neptune-2',
]

function seeded(seed) {
  let x = seed >>> 0
  return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296)
}

export function createFlight(canvas, hooks = {}) {
  const ctx = canvas.getContext('2d', { alpha: false })
  const C = {}
  let w = 0, h = 0, dpr = 1, portrait = false, k = 1
  let G = null // geometry
  let stops = [0]
  let target = -0.14, cur = -0.14, vel = 0
  let time = 0, last = 0, raf = 0, odd = false, dirty = true
  let reduce = false, held = false, hidden = false
  let lastPart = -2, lastHud = ''
  let glow = null
  const sprites = {}

  // ---------- pools ----------
  const STAR_N = 240
  const stars = new Float32Array(STAR_N * 4) // x, y, depth, size
  {
    const r = seeded(7)
    for (let i = 0; i < STAR_N; i++) {
      stars[i * 4] = r(); stars[i * 4 + 1] = r()
      stars[i * 4 + 2] = 0.15 + Math.pow(r(), 2) * 0.85
      stars[i * 4 + 3] = r() < 0.08 ? 2 : 1
    }
  }
  const POOL = 220
  const parts = new Float32Array(POOL * 6) // x, y, vx, vy, life, max
  let partHead = 0, alive = 0
  function emit(x, y, vx, vy, life) {
    const i = partHead * 6
    parts[i] = x; parts[i + 1] = y; parts[i + 2] = vx; parts[i + 3] = vy; parts[i + 4] = life; parts[i + 5] = life
    partHead = (partHead + 1) % POOL
  }

  // ---------- colours ----------
  function readColors() {
    const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    const cs = getComputedStyle(document.documentElement)
    for (const key of COLOR_KEYS) {
      probe.clearRect(0, 0, 1, 1)
      probe.fillStyle = cs.getPropertyValue('--color-' + key).trim()
      probe.fillRect(0, 0, 1, 1)
      const d = probe.getImageData(0, 0, 1, 1).data
      C[key] = `rgb(${d[0]},${d[1]},${d[2]})`
      C[key + '0'] = `rgba(${d[0]},${d[1]},${d[2]},0)`
    }
  }

  // ---------- sprites, built once per size ----------
  function makeCanvas(size) {
    const c = document.createElement('canvas')
    c.width = c.height = Math.max(2, Math.ceil(size))
    return c
  }

  function buildGlow() {
    glow = makeCanvas(96)
    const g = glow.getContext('2d')
    const gr = g.createRadialGradient(48, 48, 0, 48, 48, 48)
    gr.addColorStop(0, C.hot); gr.addColorStop(0.25, C.accent); gr.addColorStop(1, C.accent0)
    g.fillStyle = gr
    g.fillRect(0, 0, 96, 96)
  }

  function shade(g, cx, cy, r) {
    // light from the upper left; the far side falls into the ground colour
    const gr = g.createRadialGradient(cx - r * 0.45, cy - r * 0.4, r * 0.2, cx - r * 0.1, cy, r * 1.25)
    gr.addColorStop(0, C.paper0)
    gr.addColorStop(0.55, C.paper0)
    gr.addColorStop(1, C.paper)
    g.fillStyle = gr
    g.beginPath(); g.arc(cx, cy, r + 0.5, 0, TAU); g.fill()
  }

  function buildPlanet(kind, R) {
    const r = R * dpr
    const pad = kind === 'saturn' ? r * 1.4 : r * 0.1
    const size = (r + pad) * 2
    const c = makeCanvas(size)
    const g = c.getContext('2d')
    const cx = size / 2, cy = size / 2
    const rnd = seeded(kind.length * 97)
    const disc = () => { g.beginPath(); g.arc(cx, cy, r, 0, TAU) }
    const ring = (front) => {
      g.save()
      g.translate(cx, cy); g.rotate(-0.38); g.scale(1, 0.28)
      g.beginPath()
      if (front) g.arc(0, 0, r * 2.1, 0, Math.PI)
      else g.arc(0, 0, r * 2.1, Math.PI, TAU)
      g.lineWidth = r * 0.42; g.strokeStyle = C['saturn-ring']; g.globalAlpha = 0.85; g.stroke()
      g.lineWidth = r * 0.08; g.strokeStyle = C.paper; g.globalAlpha = 0.6; g.stroke()
      g.restore()
    }
    if (kind === 'saturn') ring(false)
    g.save()
    disc(); g.clip()
    if (kind === 'moon') {
      g.fillStyle = C.moon; g.fillRect(0, 0, size, size)
      g.fillStyle = C['moon-dark']
      for (let i = 0; i < 16; i++) {
        const a = rnd() * TAU, d = Math.sqrt(rnd()) * r * 0.85, cr = r * (0.04 + rnd() * 0.16)
        g.globalAlpha = 0.25 + rnd() * 0.45
        g.beginPath(); g.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, cr, 0, TAU); g.fill()
      }
    } else if (kind === 'mars') {
      g.fillStyle = C.mars; g.fillRect(0, 0, size, size)
      g.fillStyle = C['mars-2']
      for (let i = 0; i < 10; i++) {
        g.globalAlpha = 0.35 + rnd() * 0.4
        g.beginPath()
        g.ellipse(cx + (rnd() - 0.5) * r * 1.6, cy + (rnd() - 0.5) * r * 1.4, r * (0.15 + rnd() * 0.3), r * (0.05 + rnd() * 0.12), rnd() * 0.6, 0, TAU)
        g.fill()
      }
      g.globalAlpha = 0.8; g.fillStyle = C.moon
      g.beginPath(); g.ellipse(cx, cy - r * 0.93, r * 0.32, r * 0.1, 0, 0, TAU); g.fill()
    } else if (kind === 'jupiter') {
      g.fillStyle = C.jupiter; g.fillRect(0, 0, size, size)
      let y = cy - r
      while (y < cy + r) {
        const bh = r * (0.06 + rnd() * 0.14)
        g.globalAlpha = 0.3 + rnd() * 0.55
        g.fillStyle = rnd() < 0.6 ? C['jupiter-2'] : C.jupiter
        g.fillRect(0, y, size, bh)
        y += bh + r * (0.03 + rnd() * 0.08)
      }
      g.globalAlpha = 0.9; g.fillStyle = C['jupiter-spot']
      g.beginPath(); g.ellipse(cx + r * 0.25, cy + r * 0.32, r * 0.2, r * 0.11, 0, 0, TAU); g.fill()
    } else if (kind === 'saturn') {
      g.fillStyle = C.saturn; g.fillRect(0, 0, size, size)
      for (let i = 0; i < 6; i++) {
        g.globalAlpha = 0.25; g.fillStyle = C['saturn-ring']
        g.fillRect(0, cy - r + rnd() * r * 2, size, r * (0.05 + rnd() * 0.1))
      }
    } else if (kind === 'neptune') {
      g.fillStyle = C.neptune; g.fillRect(0, 0, size, size)
      g.fillStyle = C['neptune-2']
      for (let i = 0; i < 5; i++) {
        g.globalAlpha = 0.4
        g.fillRect(0, cy - r * 0.6 + i * r * 0.32, size, r * 0.08)
      }
      g.globalAlpha = 0.7; g.fillStyle = C.paper
      g.beginPath(); g.ellipse(cx - r * 0.2, cy - r * 0.25, r * 0.12, r * 0.06, 0, 0, TAU); g.fill()
    }
    g.globalAlpha = 1
    shade(g, cx, cy, r)
    g.restore()
    if (kind === 'saturn') ring(true)
    return { c, half: size / 2 / dpr }
  }

  // ---------- layout ----------
  function layout() {
    const nw = canvas.clientWidth, nh = canvas.clientHeight
    if (!nw || !nh) return
    const sizeChanged = Math.abs(nw - w) > 1 || Math.abs(nh - h) > nh * 0.15
    w = nw; h = nh
    const big = w * h > 1.4e6
    dpr = Math.min(window.devicePixelRatio || 1, big ? 1.5 : 2)
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    portrait = h > w * 1.05
    k = clamp(Math.min(w / 1440, h / 860) * 1.3, 0.6, 1.45)
    const A = portrait ? { x: 0.1 * w, y: 0.9 * h } : { x: 0.1 * w, y: 0.84 * h }
    const M = portrait ? { x: 0.84 * w, y: 0.8 * h } : { x: 0.76 * w, y: 0.64 * h }
    const L = Math.hypot(M.x - A.x, M.y - A.y)
    const u = { x: (M.x - A.x) / L, y: (M.y - A.y) / L }
    const earthR = Math.max(w, h) * (portrait ? 2.2 : 1.3)
    const breech = 46 * k
    const n = Math.max(12, Math.round((L - breech) / (34 * k)))
    G = {
      A, M, L, u, breech, angle: Math.atan2(u.y, u.x),
      pivot: { x: (A.x + M.x) / 2, y: (A.y + M.y) / 2 },
      earth: { x: w * (portrait ? 0.5 : 0.52), y: h * (portrait ? 0.965 : 0.93) + earthR, r: earthR },
      coils: Array.from({ length: n }, (_, i) => breech + ((i + 0.5) * (L - breech)) / n),
      cruise: portrait ? { x: 0.86 * w, y: 0.66 * h } : { x: 0.64 * w, y: 0.66 * h },
      park: portrait ? { x: 0.8 * w, y: 0.2 * h } : { x: 0.84 * w, y: 0.42 * h },
      unit: portrait ? w * 0.9 : h,
    }
    const eg = ctx.createLinearGradient(G.earth.x - earthR * 0.35, G.earth.y - earthR, G.earth.x + earthR * 0.5, G.earth.y - earthR * 0.75)
    eg.addColorStop(0, C['earth-night']); eg.addColorStop(0.55, C['earth-night']); eg.addColorStop(1, C['earth-day'])
    G.earthFill = eg
    if (sizeChanged || !sprites.moon) {
      buildGlow()
      for (const b of BODIES) sprites[b.kind] = buildPlanet(b.kind, b.r * G.unit)
    }
    measure()
    dirty = true
  }

  function measure() {
    const els = document.querySelectorAll('[data-stage]')
    stops = [...els].map((el) => el.getBoundingClientRect().top + window.scrollY)
    onScroll()
  }

  function stageOf(y) {
    if (!stops.length) return 0
    if (y <= stops[0]) return 0
    for (let i = 0; i < stops.length - 1; i++) {
      if (y < stops[i + 1]) return i + (y - stops[i]) / (stops[i + 1] - stops[i])
    }
    return stops.length - 1 + (y - stops[stops.length - 1]) / h
  }

  function onScroll() {
    target = stageOf(window.scrollY)
    if (reduce) cur = target
    dirty = true
    wake()
  }

  // ---------- the camera on the orbit group ----------
  function group(s) {
    const p = G.pivot
    const K1 = portrait ? { x: p.x, y: p.y + 0.02 * h, z: 0.9 } : { x: 0.765 * w, y: 0.62 * h, z: 0.62 }
    const K2 = portrait ? { x: p.x + 0.06 * w, y: 0.74 * h, z: 1 } : { x: 0.77 * w, y: 0.56 * h, z: 0.66 }
    let x, y, z
    if (s <= 1) {
      const t = smooth(seg(s, 0.1, 1))
      x = lerp(p.x, K1.x, t); y = lerp(p.y, K1.y, t); z = lerp(1, K1.z, t)
    } else {
      const t = smooth(seg(s, 1, 1.9))
      x = lerp(K1.x, K2.x, t); y = lerp(K1.y, K2.y, t); z = lerp(K1.z, K2.z, t)
    }
    if (s < 0) y += -s * 2.4 * h // the entrance: the rail rises into place
    const fall = seg(s, FIRE_END, 3.0)
    y += fall * fall * 1.3 * h
    z *= 1 - 0.4 * fall
    return { x, y, z, fall }
  }
  const toScreen = (g, px, py) => ({ x: g.x + (px - G.pivot.x) * g.z, y: g.y + (py - G.pivot.y) * g.z })
  function railPoint(g, along, off = 0, recoil = 0) {
    const a = along + recoil
    return toScreen(g, G.A.x + G.u.x * a - G.u.y * off, G.A.y + G.u.y * a + G.u.x * off)
  }

  // ---------- drawing ----------
  function useGroup(g) {
    ctx.setTransform(dpr * g.z, 0, 0, dpr * g.z, dpr * (g.x - G.pivot.x * g.z), dpr * (g.y - G.pivot.y * g.z))
  }

  function drawEarth() {
    const e = G.earth
    ctx.fillStyle = G.earthFill
    ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, TAU); ctx.fill()
    ctx.strokeStyle = C.sky
    const widths = [22, 9, 3, 1.25], alphas = [0.04, 0.09, 0.35, 0.9]
    for (let i = 0; i < 4; i++) {
      ctx.globalAlpha = alphas[i]; ctx.lineWidth = widths[i]
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r + widths[i] * 0.3, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke()
    }
    ctx.globalAlpha = 1
  }

  function drawStation(part, level) {
    ctx.lineWidth = 1
    for (let dir = -1; dir <= 1; dir += 2) {
      const len = 118 * k, wd = 40 * k
      const top = dir < 0 ? -16 * k - len : 16 * k
      ctx.fillStyle = C.panel
      ctx.fillRect(-58 * k - wd / 2, top, wd, len)
      ctx.strokeStyle = part === 0 ? C.accent : C.steel
      ctx.lineWidth = part === 0 ? 2 : 1
      ctx.strokeRect(-58 * k - wd / 2, top, wd, len)
      ctx.lineWidth = 1
      ctx.strokeStyle = C['steel-dark']
      ctx.beginPath()
      for (let i = 1; i < 6; i++) { const yy = top + (len * i) / 6; ctx.moveTo(-58 * k - wd / 2, yy); ctx.lineTo(-58 * k + wd / 2, yy) }
      ctx.moveTo(-58 * k, top); ctx.lineTo(-58 * k, top + len)
      ctx.stroke()
    }
    ctx.fillStyle = C['steel-dark']; ctx.strokeStyle = C.steel; ctx.lineWidth = 1.25
    ctx.fillRect(-82 * k, -16 * k, 64 * k, 32 * k)
    ctx.strokeRect(-82 * k, -16 * k, 64 * k, 32 * k)
    if (part === 0) {
      // power flowing from the arrays to the bank
      ctx.strokeStyle = C.accent; ctx.lineWidth = 2
      ctx.setLineDash([4 * k, 8 * k]); ctx.lineDashOffset = -time * 60 * k
      ctx.beginPath()
      ctx.moveTo(-58 * k, -120 * k); ctx.lineTo(-58 * k, 0); ctx.lineTo(-14 * k, 0)
      ctx.moveTo(-58 * k, 120 * k); ctx.lineTo(-58 * k, 0)
      ctx.stroke()
      ctx.setLineDash([])
    }
    for (let i = 0; i < 3; i++) {
      const x = -14 * k + i * 15 * k
      ctx.fillStyle = C['steel-dark']
      ctx.fillRect(x, -12 * k, 11 * k, 24 * k)
      ctx.fillStyle = C.accent
      ctx.globalAlpha = 0.35 + 0.65 * level
      const fh = 22 * k * level
      ctx.fillRect(x + 1.5 * k, 11 * k - fh, 8 * k, fh)
      ctx.globalAlpha = 1
      ctx.strokeStyle = part === 1 ? C.accent : C.steel
      ctx.lineWidth = part === 1 ? 2 : 1
      ctx.strokeRect(x, -12 * k, 11 * k, 24 * k)
    }
  }

  function coilEnergy(i, x, s, sledX, firing, q) {
    let e = 0
    if (s < 1.95 && !reduce) e = 0.1 * (0.5 + 0.5 * Math.sin(time * 2.4 - x * 0.025))
    if (s >= PARTS_AT + PART_LEN * 2 && s < FIRE_START) {
      const frac = (x - G.breech) / (G.L - G.breech)
      if (frac < q) e = Math.max(e, 0.34 + (reduce ? 0 : 0.08 * Math.sin(time * 7 + i)))
    }
    if (firing) {
      const behind = sledX - x
      if (behind > -14 * k && behind < 150 * k) e = Math.max(e, 1 - Math.max(0, behind) / (150 * k))
    }
    if (s >= FIRE_END) e = Math.max(e, (1 - seg(s, FIRE_END, 2.72)) * (x / G.L) * 0.8)
    return e
  }

  function drawRail(s, part, sledX, firing, heat) {
    const L = G.L, half = 12 * k, breech = G.breech
    ctx.strokeStyle = C['steel-dark']; ctx.lineWidth = 1.25
    ctx.beginPath()
    ctx.moveTo(breech - 6 * k, -half); ctx.lineTo(L, -half)
    ctx.moveTo(breech - 6 * k, half); ctx.lineTo(L, half)
    const step = 22 * k
    for (let x = breech, i = 0; x < L - step; x += step, i++) {
      ctx.moveTo(x, i % 2 ? -half : half); ctx.lineTo(x + step, i % 2 ? half : -half)
    }
    ctx.stroke()
    const q = seg(s, PARTS_AT + PART_LEN * 2, PARTS_AT + PART_LEN * 3)
    const lit = []
    ctx.fillStyle = C.steel
    for (let i = 0; i < G.coils.length; i++) ctx.fillRect(G.coils[i] - 3 * k, -9.5 * k, 6 * k, 19 * k)
    for (let i = 0; i < G.coils.length; i++) {
      const x = G.coils[i]
      const e = coilEnergy(i, x, s, sledX, firing, q)
      if (e < 0.02) continue
      ctx.globalAlpha = Math.min(1, e * 1.3)
      ctx.fillStyle = e > 0.6 ? C.hot : C.accent
      ctx.fillRect(x - 3 * k, -9.5 * k, 6 * k, 19 * k)
      if (e > 0.15) lit.push(x, e)
    }
    ctx.globalAlpha = 1
    ctx.strokeStyle = C.accent; ctx.lineWidth = (part === 2 ? 3 : 2) * k
    ctx.beginPath()
    ctx.moveTo(breech, -4.5 * k); ctx.lineTo(L, -4.5 * k)
    ctx.moveTo(breech, 4.5 * k); ctx.lineTo(L, 4.5 * k)
    ctx.stroke()
    if (heat > 0) {
      ctx.strokeStyle = C.hot; ctx.globalAlpha = heat * 0.7
      ctx.beginPath()
      const from = L - (L - breech) * 0.6
      ctx.moveTo(from, -4.5 * k); ctx.lineTo(L, -4.5 * k)
      ctx.moveTo(from, 4.5 * k); ctx.lineTo(L, 4.5 * k)
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    ctx.fillStyle = part === 3 ? C.accent : C.steel
    ctx.fillRect(L - 2 * k, -15 * k, 7 * k, 30 * k)
    if (part === 3) {
      ctx.strokeStyle = C['ink-2']; ctx.lineWidth = 1.5
      ctx.setLineDash([6 * k, 8 * k]); ctx.lineDashOffset = -time * 40 * k
      ctx.beginPath(); ctx.moveTo(L + 12 * k, 0); ctx.lineTo(L + 160 * k, 0); ctx.stroke()
      ctx.setLineDash([])
    }
    if (lit.length) {
      ctx.globalCompositeOperation = 'lighter'
      for (let i = 0; i < lit.length; i += 2) {
        const r = 22 * k * lit[i + 1]
        ctx.globalAlpha = 0.7 * lit[i + 1]
        ctx.drawImage(glow, lit[i] - r, -r, r * 2, r * 2)
      }
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    }
  }

  function drawSled(x) {
    ctx.fillStyle = C['steel-dark']; ctx.strokeStyle = C.steel; ctx.lineWidth = 1
    ctx.fillRect(x - 22 * k, -7 * k, 36 * k, 14 * k)
    ctx.strokeRect(x - 22 * k, -7 * k, 36 * k, 14 * k)
  }

  // nose toward +x, centred on the origin, in the current transform
  function drawRocket(flame) {
    if (flame > 0) {
      const len = (40 + 40 * flame) * k * (reduce ? 1 : 0.88 + Math.random() * 0.24)
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = 0.9 * Math.min(1, flame * 1.5)
      ctx.fillStyle = C.accent
      ctx.beginPath()
      ctx.moveTo(-38 * k, -4.5 * k)
      ctx.quadraticCurveTo(-40 * k - len * 0.5, -8 * k, -40 * k - len, 0)
      ctx.quadraticCurveTo(-40 * k - len * 0.5, 8 * k, -38 * k, 4.5 * k)
      ctx.fill()
      ctx.fillStyle = C.hot
      ctx.beginPath()
      ctx.moveTo(-38 * k, -3 * k)
      ctx.quadraticCurveTo(-40 * k - len * 0.25, -4 * k, -40 * k - len * 0.5, 0)
      ctx.quadraticCurveTo(-40 * k - len * 0.25, 4 * k, -38 * k, 3 * k)
      ctx.fill()
      const r = 26 * k * (0.6 + flame * 0.6)
      ctx.globalAlpha = 0.55 * flame
      ctx.drawImage(glow, -44 * k - r, -r, r * 2, r * 2)
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    }
    ctx.fillStyle = C.steel
    ctx.beginPath()
    ctx.moveTo(-22 * k, -5.5 * k); ctx.lineTo(-36 * k, -13 * k); ctx.lineTo(-36 * k, -5.5 * k); ctx.closePath()
    ctx.moveTo(-22 * k, 5.5 * k); ctx.lineTo(-36 * k, 13 * k); ctx.lineTo(-36 * k, 5.5 * k); ctx.closePath()
    ctx.fill()
    ctx.fillStyle = C['steel-dark']
    ctx.beginPath()
    ctx.moveTo(-34 * k, -4 * k); ctx.lineTo(-40 * k, -6 * k); ctx.lineTo(-40 * k, 6 * k); ctx.lineTo(-34 * k, 4 * k)
    ctx.fill()
    ctx.fillStyle = C.ink
    ctx.beginPath()
    ctx.moveTo(-34 * k, -5.5 * k); ctx.lineTo(16 * k, -5.5 * k)
    ctx.quadraticCurveTo(34 * k, -4.5 * k, 42 * k, 0)
    ctx.quadraticCurveTo(34 * k, 4.5 * k, 16 * k, 5.5 * k)
    ctx.lineTo(-34 * k, 5.5 * k)
    ctx.fill()
    ctx.fillStyle = C['ink-2']; ctx.globalAlpha = 0.55
    ctx.fillRect(-34 * k, 1.5 * k, 50 * k, 4 * k)
    ctx.globalAlpha = 1
    ctx.fillStyle = C.accent
    ctx.fillRect(-6 * k, -5.5 * k, 4 * k, 11 * k)
  }

  function drawStars(s, alpha) {
    if (alpha <= 0) return
    const travel = Math.max(0, s - FIRE_END) * 1.7 + (reduce || held ? 0 : time * 0.006)
    const streak = reduce ? 0 : clamp(Math.abs(vel) * h * 0.09, 0, h * 0.35)
    ctx.fillStyle = C.ink
    for (let band = 0; band < 3; band++) {
      const lo = band / 3, hi = (band + 1) / 3
      ctx.globalAlpha = alpha * (0.3 + band * 0.25)
      ctx.beginPath()
      for (let i = 0; i < STAR_N; i++) {
        const d = stars[i * 4 + 2]
        if (d < lo || d >= hi) continue
        const sz = stars[i * 4 + 3]
        const y = ((stars[i * 4 + 1] + travel * d) % 1) * (h + 40) - 20
        const len = sz + streak * d
        ctx.rect(stars[i * 4] * w, y - len, sz, len)
      }
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  function drawBodies(s) {
    for (const b of BODIES) {
      const off = s - b.stage
      if (off < -0.9 || off > 0.9) continue
      const sp = sprites[b.kind]
      const scale = 1 + off * 0.18
      const half = sp.half * scale
      const x = G.park.x + off * 0.06 * w
      const y = G.park.y + off * 1.35 * h
      if (y + half < 0 || y - half > h) continue
      ctx.drawImage(sp.c, x - half, y - half, half * 2, half * 2)
    }
  }

  function freeRocket(s, g0) {
    // from the muzzle (at the moment of release) to the cruise position, turning to point up
    const t = easeOut3(seg(s, FIRE_END, CRUISE_AT))
    const m = railPoint(g0, G.L)
    const c1 = { x: m.x + G.u.x * w * 0.16, y: m.y + G.u.y * w * 0.16 }
    const end = G.cruise
    const a = 1 - t
    let x = a * a * m.x + 2 * a * t * c1.x + t * t * end.x
    let y = a * a * m.y + 2 * a * t * c1.y + t * t * end.y
    let ang = lerp(G.angle, -Math.PI / 2, smooth(seg(s, FIRE_END, CRUISE_AT)))
    let sc = lerp(g0.z, portrait ? 1.1 : 1.6, smooth(seg(s, FIRE_END, CRUISE_AT)))
    if (!reduce) {
      const settle = seg(s, FIRE_END + 0.1, CRUISE_AT)
      x += Math.sin(time * 0.9) * 4 * k * settle
      ang += Math.sin(time * 1.3) * 0.025 * settle
    }
    const away = seg(s, 7.2, 8)
    sc *= 1 - 0.75 * away
    y -= away * away * 0.75 * h
    return { x, y, ang, sc }
  }

  function render(dt) {
    if (!G) return
    const s = cur
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = C.paper
    ctx.fillRect(0, 0, w, h)

    drawStars(s, seg(s, FIRE_END, 2.92))
    drawBodies(s)

    // the rail and what happens on it
    const part = s >= PARTS_AT && s < FIRE_START ? Math.min(3, Math.floor((s - PARTS_AT) / PART_LEN)) : -1
    const fire = seg(s, FIRE_START, FIRE_END)
    const firing = s > FIRE_START && s < FIRE_END
    const home = G.breech + 18 * k, end = G.L - 22 * k
    const sledX = lerp(home, end, fire * fire)
    const level = s < PARTS_AT + PART_LEN ? 0.12 : s < FIRE_START ? lerp(0.12, 1, seg(s, PARTS_AT + PART_LEN, PARTS_AT + PART_LEN * 2)) : 1 - fire
    const recoil = -10 * k * (fire * fire) * (1 - seg(s, FIRE_END, 2.75))
    const heat = s >= FIRE_END ? 1 - seg(s, FIRE_END, 2.8) : 0
    const g = group(s)
    if (g.fall < 0.999) {
      useGroup(g)
      drawEarth()
      ctx.translate(G.A.x + G.u.x * recoil, G.A.y + G.u.y * recoil)
      ctx.rotate(G.angle)
      drawStation(part, level)
      drawRail(s, part, sledX, firing, heat)
      drawSled(sledX)
      if (s < FIRE_END) { ctx.translate(sledX, 0); drawRocket(0) }
      // muzzle flash
      const flash = s >= FIRE_END ? 1 - seg(s, FIRE_END, 2.69) : 0
      if (flash > 0) {
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        useGroup(g)
        ctx.translate(G.A.x, G.A.y); ctx.rotate(G.angle)
        const r = (1 - flash) * 90 * k + 14 * k
        ctx.globalCompositeOperation = 'lighter'
        ctx.globalAlpha = flash
        ctx.drawImage(glow, G.L - r, -r, r * 2, r * 2)
        ctx.globalAlpha = 1
        ctx.globalCompositeOperation = 'source-over'
      }
    }

    // sparks off the sled while it accelerates (screen space)
    if (firing && !reduce && dt > 0) {
      const p = railPoint(g, sledX - 22 * k, 0, recoil)
      const n = 2 + Math.floor(fire * 4)
      for (let i = 0; i < n; i++) {
        const sp = (60 + Math.random() * 220) * k
        emit(p.x, p.y, -G.u.x * sp + (Math.random() - 0.5) * 90 * k, -G.u.y * sp + (Math.random() - 0.5) * 90 * k, 0.2 + Math.random() * 0.35)
      }
    }

    // the rocket on its own
    if (s >= FIRE_END) {
      const g0 = group(FIRE_END - 0.0001)
      const r = freeRocket(s, g0)
      const burn = clamp(0.35 + Math.abs(vel) * 2.2, 0, 1) * seg(s, FIRE_END + 0.02, FIRE_END + 0.12)
      if (!reduce && dt > 0 && burn > 0) {
        const bx = r.x - Math.cos(r.ang) * 44 * k * r.sc, by = r.y - Math.sin(r.ang) * 44 * k * r.sc
        const n = 1 + Math.floor(burn * 3)
        for (let i = 0; i < n; i++) {
          const sp = (90 + Math.random() * 120) * k * r.sc
          emit(bx, by, -Math.cos(r.ang) * sp + (Math.random() - 0.5) * 30 * k, -Math.sin(r.ang) * sp + Math.abs(vel) * h * 0.6, 0.35 + Math.random() * 0.4)
        }
      }
      stepParticles(dt)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.translate(r.x, r.y); ctx.rotate(r.ang); ctx.scale(r.sc, r.sc)
      drawRocket(burn)
    } else {
      stepParticles(dt)
    }

    // part and HUD hooks: only on change
    const shownPart = part >= 0 ? part : s >= FIRE_START && s < 3 ? 4 : -1
    if (shownPart !== lastPart) { lastPart = shownPart; hooks.onPart?.(shownPart) }
    if (hooks.onHud) {
      const hud = hooks.hud(s)
      if (hud !== lastHud) { lastHud = hud; hooks.onHud(hud, s) }
    }
  }

  function stepParticles(dt) {
    alive = 0
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.globalCompositeOperation = 'lighter'
    const sz = 7 * k
    for (let i = 0; i < POOL; i++) {
      const j = i * 6
      if (parts[j + 4] <= 0) continue
      parts[j + 4] -= dt
      if (parts[j + 4] <= 0) continue
      alive++
      parts[j] += parts[j + 2] * dt
      parts[j + 1] += parts[j + 3] * dt
      const life = parts[j + 4] / parts[j + 5]
      ctx.globalAlpha = life * 0.8
      const r = sz * (0.4 + life)
      ctx.drawImage(glow, parts[j] - r, parts[j + 1] - r, r * 2, r * 2)
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }

  // ---------- the loop ----------
  function frame(now) {
    raf = 0
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0
    last = now
    if (!held && !reduce) time += dt
    const prev = cur
    if (reduce) cur = target
    else {
      cur += (target - cur) * (1 - Math.exp(-dt * 6.5))
      if (Math.abs(target - cur) < 1e-4) cur = target
    }
    vel = lerp(vel, dt > 0 ? (cur - prev) / dt : 0, 0.25)
    const moving = cur !== prev || alive > 0 || Math.abs(vel) > 1e-3
    const ambient = !held && !reduce // flicker, sway, shimmer
    if (moving || dirty) {
      render(dt); dirty = false
    } else if (ambient) {
      odd = !odd
      if (odd) render(dt * 2) // idle: 30fps is plenty for a flicker
    }
    if (!hidden && (moving || ambient || dirty)) raf = requestAnimationFrame(frame)
    else last = 0
  }

  function wake() {
    if (!raf && !hidden && G) raf = requestAnimationFrame(frame)
  }

  // ---------- lifecycle ----------
  const mq = matchMedia('(prefers-reduced-motion: reduce)')
  const onMq = () => { reduce = mq.matches; if (reduce) { cur = target; vel = 0 } dirty = true; wake() }
  const onVis = () => { hidden = document.hidden; if (!hidden) { last = 0; wake() } }
  let rt = 0
  const onResize = () => { clearTimeout(rt); rt = setTimeout(layout, 120) }
  const ro = new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(measure, 120) })

  readColors()
  reduce = mq.matches
  if (reduce) cur = target = 0
  layout()
  if (!reduce) cur = -0.14
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onResize)
  mq.addEventListener('change', onMq)
  document.addEventListener('visibilitychange', onVis)
  ro.observe(document.body)
  document.fonts?.ready.then(measure)
  wake()

  return {
    setHeld(v) { held = v; dirty = true; wake() },
    stageTop(i) { return stops[i] },
    destroy() {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onResize)
      mq.removeEventListener('change', onMq)
      document.removeEventListener('visibilitychange', onVis)
      ro.disconnect()
    },
  }
}
