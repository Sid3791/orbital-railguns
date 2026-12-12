<script setup>
import { onMounted, onBeforeUnmount, ref } from 'vue'
import SpaceFlight from './components/SpaceFlight.vue'
import Txt from './components/Txt.vue'
import { team, stats, railParts, innovators, mentor, log, questions, documents } from './content.js'

const links = [
  { id: 'problem', label: 'Problem' },
  { id: 'rail', label: 'Rail' },
  { id: 'stats', label: 'Numbers' },
  { id: 'innovators', label: 'Innovators' },
  { id: 'log', label: 'Log' },
  { id: 'submission', label: 'Submission' },
]
const statusWord = { done: 'Done', now: 'In progress', next: 'Next' }
const part = ref(-1)
const current = ref('')

// "Fire the rail": a long, eased scroll so the launch plays out on its own.
let flying = 0
function flyTo(e, id) {
  const el = document.getElementById(id)
  if (!el) return
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  e.preventDefault()
  const from = window.scrollY
  const to = el.getBoundingClientRect().top + from
  const dur = Math.min(4200, 900 + Math.abs(to - from) * 0.55)
  const start = performance.now()
  const stop = () => { cancelAnimationFrame(flying); flying = 0; off() }
  const off = () => ['wheel', 'touchstart', 'keydown'].forEach((t) => window.removeEventListener(t, stop))
  ;['wheel', 'touchstart', 'keydown'].forEach((t) => window.addEventListener(t, stop, { passive: true }))
  const step = (now) => {
    const t = Math.min(1, (now - start) / dur)
    const q = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
    window.scrollTo(0, from + (to - from) * q)
    if (t < 1) flying = requestAnimationFrame(step)
    else { off(); history.replaceState(null, '', '#' + id) }
  }
  cancelAnimationFrame(flying)
  flying = requestAnimationFrame(step)
}

// Count-up for any stat that holds a real number.
const shown = ref(stats.map((s) => (typeof s.value === 'number' ? 0 : null)))
let io, here
onMounted(() => {
  const grid = document.querySelector('.stats')
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return
    io.disconnect()
    const start = performance.now()
    const tick = (now) => {
      const t = reduce ? 1 : Math.min(1, (now - start) / 1400)
      const q = 1 - Math.pow(1 - t, 4)
      shown.value = stats.map((s) => (typeof s.value === 'number' ? s.value * q : null))
      if (t < 1) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }, { threshold: 0.4 })
  if (grid) io.observe(grid)

  const reveal = new IntersectionObserver((es) => es.forEach((en) => {
    if (en.isIntersecting) { en.target.classList.add('is-in'); reveal.unobserve(en.target) }
  }), { rootMargin: '0px 0px -15% 0px' })
  document.querySelectorAll('[data-reveal]').forEach((el) => reveal.observe(el))

  // Mark the nav link for the section in the middle of the screen.
  const ids = new Set(links.map((l) => l.id))
  here = new IntersectionObserver((es) => es.forEach((en) => {
    if (en.isIntersecting) current.value = ids.has(en.target.id) ? en.target.id : ''
  }), { rootMargin: '-50% 0px -50% 0px' })
  document.querySelectorAll('[data-stage]').forEach((el) => here.observe(el))
})
onBeforeUnmount(() => { io?.disconnect(); here?.disconnect() })

const fmt = (v, i) => {
  const s = stats[i].value
  const dec = Number.isInteger(s) ? 0 : String(s).split('.')[1]?.length || 1
  return v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec })
}
</script>

<template>
  <a class="skip" href="#main">Skip to content</a>
  <SpaceFlight @part="(p) => (part = p)" />

  <header class="nav">
    <div class="container nav__inner">
      <a class="wordmark" href="#top" aria-label="Orbital Railguns, back to the top">{{ team.name }}</a>
      <nav class="nav__links" aria-label="Sections">
        <a v-for="l in links" :key="l.id" :href="`#${l.id}`" :aria-current="current === l.id ? 'true' : undefined" @click="flyTo($event, l.id)">{{ l.label }}</a>
      </nav>
      <p class="nav__entry">Conrad entry <Txt :v="team.conradId" /></p>
    </div>
  </header>

  <main id="main">
    <section id="top" class="stage hero" data-stage>
      <div class="container hero__inner">
        <h1 class="hero__head">The launch pad is already in&nbsp;orbit.</h1>
        <p class="hero__lede">An orbiting railgun gives rockets their speed with electricity instead of fuel.</p>
        <div class="hero__actions">
          <a class="btn" href="#stats" @click="flyTo($event, 'stats')">Fire the rail</a>
          <a class="btn btn--quiet" href="#innovators" @click="flyTo($event, 'innovators')">Meet the innovators</a>
        </div>
      </div>
    </section>

    <section id="problem" class="stage" data-stage>
      <div class="container">
        <div class="panel" data-reveal>
          <h2 class="stage__head">Most of a rocket is its own fuel.</h2>
          <p class="formula" role="img" aria-label="The rocket equation: delta v equals exhaust speed times the natural log of full mass over empty mass">
            <span aria-hidden="true">Δv = v<sub>e</sub> ln(m<sub>0</sub>/m<sub>f</sub>)</span>
          </p>
          <dl class="terms">
            <div><dt>Δv</dt><dd>The change in speed the mission needs</dd></div>
            <div><dt>v<sub>e</sub></dt><dd>How fast the engine throws its exhaust</dd></div>
            <div><dt>m<sub>0</sub>/m<sub>f</sub></dt><dd>Full tanks over empty</dd></div>
          </dl>
          <p class="panel__note">Speed grows only with the logarithm of that ratio, so every extra kilometre per second multiplies the fuel a rocket has to lift.</p>
        </div>
      </div>
    </section>

    <section id="rail" class="stage stage--pinned" data-stage>
      <div class="pin">
        <div class="container">
          <div class="panel">
            <h2 class="stage__head">So give it the speed in orbit.</h2>
            <p class="panel__lede">The four parts light up in the order they work, then the rail fires.</p>
            <ol class="parts">
              <li v-for="(p, i) in railParts" :key="p.part" class="parts__item" :class="{ 'is-active': part === i, 'is-done': part > i }">
                <span class="parts__num" aria-hidden="true">{{ i + 1 }}</span>
                <div>
                  <p class="parts__name">{{ p.part }}</p>
                  <p class="parts__what">{{ p.what }}. <Txt :v="p.value" /></p>
                </div>
              </li>
            </ol>
          </div>
        </div>
      </div>
    </section>

    <section id="stats" class="stage" data-stage>
      <div class="container">
        <div class="panel panel--wide" data-reveal>
          <h2 class="stage__head">The numbers we are chasing.</h2>
          <dl class="stats">
            <div v-for="(s, i) in stats" :key="s.label" class="stat">
              <dt class="stat__label">{{ s.label }}</dt>
              <dd class="stat__value">
                <span v-if="typeof s.value === 'number'" class="stat__num">{{ fmt(shown[i], i) }}</span>
                <Txt v-else :v="s.value" />
                <span class="stat__unit">{{ s.unit }}</span>
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </section>

    <section id="innovators" class="stage" data-stage>
      <div class="container">
        <div class="panel" data-reveal>
          <h2 class="stage__head">The people building the rail.</h2>
          <ul class="crew">
            <li v-for="(p, i) in innovators" :key="i" class="crew__row">
              <p class="crew__name"><Txt :v="p.name" /></p>
              <p class="crew__meta"><Txt :v="p.role" />. <Txt :v="p.owns" /></p>
            </li>
            <li class="crew__row crew__row--mentor">
              <p class="crew__name"><Txt :v="mentor.name" /></p>
              <p class="crew__meta">Mentor, <Txt :v="mentor.from" />. <Txt :v="mentor.helps" /></p>
            </li>
          </ul>
        </div>
      </div>
    </section>

    <section id="log" class="stage" data-stage>
      <div class="container">
        <div class="panel" data-reveal>
          <h2 class="stage__head">Where the build stands.</h2>
          <ol class="timeline">
            <li v-for="(m, i) in log" :key="i" class="timeline__stop" :class="`is-${m.status}`">
              <span class="timeline__node" aria-hidden="true"></span>
              <p class="timeline__what">{{ m.what }}</p>
              <p class="timeline__meta"><Txt :v="m.when" /><span v-if="m.status !== 'next'" class="timeline__status">{{ statusWord[m.status] }}</span></p>
            </li>
          </ol>
        </div>
      </div>
    </section>

    <section id="questions" class="stage" data-stage>
      <div class="container">
        <div class="panel" data-reveal>
          <h2 class="stage__head">What we still have to prove.</h2>
          <div class="questions">
            <article v-for="q in questions" :key="q.q" class="question">
              <h3 class="question__q">{{ q.q }}</h3>
              <p class="question__a">{{ q.a }}</p>
            </article>
          </div>
        </div>
      </div>
    </section>

    <section id="submission" class="stage" data-stage>
      <div class="container">
        <div class="panel" data-reveal>
          <h2 class="stage__head">Read the full submission.</h2>
          <ul class="docs">
            <li v-for="d in documents" :key="d.name">
              <a v-if="d.url" class="docs__row" :href="d.url" target="_blank" rel="noopener">
                <span class="docs__name">{{ d.name }}</span>
                <span class="docs__state">Opens in a new tab</span>
              </a>
              <div v-else class="docs__row is-pending">
                <span class="docs__name">{{ d.name }}</span>
                <span class="docs__state">Link coming</span>
              </div>
            </li>
          </ul>
          <p class="docs__contact">Questions from judges go to <Txt :v="team.email" />.</p>
        </div>
      </div>
    </section>
  </main>

  <footer class="footer">
    <div class="container footer__inner">
      <p class="footer__mark">{{ team.name }}</p>
      <dl class="footer__facts">
        <div><dt>Conrad ID</dt><dd><Txt :v="team.conradId" /></dd></div>
        <div><dt>School</dt><dd><Txt :v="team.school" /></dd></div>
        <div><dt>Category</dt><dd><Txt :v="team.category" /></dd></div>
        <div><dt>Season</dt><dd><Txt :v="team.season" /></dd></div>
      </dl>
      <p class="footer__note">An entry to the Conrad Challenge. The flight on this page illustrates the concept; it is not a simulation, and the planets are not to scale.</p>
    </div>
  </footer>
</template>
