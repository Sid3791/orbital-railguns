<script setup>
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { Pause, Play } from 'lucide-vue-next'
import { createFlight, FIRE_END } from '../scene/flight.js'
import { stops } from '../content.js'
import { formatKm } from '../format.js'

const emit = defineEmits(['part'])
const canvas = ref(null)
const held = ref(false)
const km = ref('')
const where = ref('')
const inFlight = ref(false)
let flight

function hud(s) {
  if (s < FIRE_END) return 'rail'
  const i = Math.min(stops.length - 1, Math.floor(s))
  const j = Math.min(stops.length - 1, i + 1)
  const f = Math.min(1, s - i)
  const a = Math.log10(stops[i].km), b = Math.log10(stops[j].km)
  const d = Math.pow(10, a + (b - a) * f)
  const near = stops[Math.min(stops.length - 1, Math.round(s))]
  return formatKm(d) + '|' + (Math.abs(s - Math.round(s)) < 0.35 && Math.round(s) >= 3 ? near.name : 'In transit')
}

onMounted(() => {
  flight = createFlight(canvas.value, {
    onPart: (p) => emit('part', p),
    hud,
    onHud: (text) => {
      inFlight.value = text !== 'rail'
      if (text === 'rail') return
      const [a, b] = text.split('|')
      km.value = a
      where.value = b
    },
  })
})
onBeforeUnmount(() => flight?.destroy())

function toggle() {
  held.value = !held.value
  flight?.setHeld(held.value)
}
</script>

<template>
  <div class="flight">
    <canvas
      ref="canvas"
      class="flight__canvas launch-diagram"
      role="img"
      aria-label="Diagram of the concept, driven by scrolling: a rail in orbit above Earth charges from its solar arrays, fires a rocket, and the rocket flies on past the Moon, Mars, Jupiter, Saturn and Neptune."
    ></canvas>
    <div class="flight__hud" :class="{ 'is-on': inFlight }" aria-hidden="true">
      <span class="flight__km">{{ km }}</span>
      <span class="flight__where">{{ where }}</span>
    </div>
    <button type="button" class="flight__toggle" :aria-pressed="held" @click="toggle">
      <Pause v-if="!held" :size="16" aria-hidden="true" />
      <Play v-else :size="16" aria-hidden="true" />
      <span>{{ held ? 'Play motion' : 'Pause motion' }}</span>
    </button>
  </div>
</template>
