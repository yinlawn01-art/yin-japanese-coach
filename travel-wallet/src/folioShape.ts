/** Normalized 0–1 silhouette: rounded page with five right-edge folder tabs. */
export const FOLIO_PATH = (() => {
  const rx = 0.074
  const ry = 0.036
  const tabW = 0.086
  const trx = 0.028
  const tryR = 0.013
  const inset = 1 - tabW
  const yStart = 0.108
  const yEnd = 0.888
  const gap = 0.011
  const weights = [1.32, 1, 1, 1, 1]
  const weightSum = weights.reduce((a, b) => a + b, 0)
  const usable = yEnd - yStart - gap * (weights.length - 1)
  let y = yStart
  const tabs = weights.map((wt) => {
    const h = (usable * wt) / weightSum
    const top = y
    const bot = y + h
    y = bot + gap
    return { top, bot }
  })

  const f = (n: number) => n.toFixed(4)
  let d = `M ${f(rx)} 0 H ${f(inset - rx)} A ${f(rx)} ${f(ry)} 0 0 1 ${f(inset)} ${f(ry)} V ${f(tabs[0].top)}`
  for (let i = 0; i < tabs.length; i++) {
    const t = tabs[i]
    d += ` H ${f(1 - trx)}`
    d += ` A ${f(trx)} ${f(tryR)} 0 0 1 ${f(1)} ${f(t.top + tryR)}`
    d += ` V ${f(t.bot - tryR)}`
    d += ` A ${f(trx)} ${f(tryR)} 0 0 1 ${f(1 - trx)} ${f(t.bot)}`
    d += ` H ${f(inset)}`
    if (i < tabs.length - 1) d += ` V ${f(tabs[i + 1].top)}`
  }
  d += ` V ${f(1 - ry)}`
  d += ` A ${f(rx)} ${f(ry)} 0 0 1 ${f(inset - rx)} 1`
  d += ` H ${f(rx)}`
  d += ` A ${f(rx)} ${f(ry)} 0 0 1 0 ${f(1 - ry)}`
  d += ` V ${f(ry)}`
  d += ` A ${f(rx)} ${f(ry)} 0 0 1 ${f(rx)} 0 Z`
  return d
})()
