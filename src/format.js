export function formatKm(km) {
  if (km < 1e6) return Math.round(km).toLocaleString('en-US') + ' km'
  if (km < 1e9) return (km / 1e6).toFixed(km < 1e8 ? 1 : 0) + ' million km'
  return (km / 1e9).toFixed(1) + ' billion km'
}
