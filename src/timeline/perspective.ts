/**
 * A pista em perspectiva. A distância é contada em páginas: 0 é a que está na frente, 1 é a seguinte.
 * Perto, o chão é quase plano; longe, ele sobe, como uma rampa.
 */
export const FAR = 4.6
export const NEAR = -0.95
const DEPTH = 0.4
const CURVE = 0.34

export const scaleAt = (distance: number) => 1 / (1 + DEPTH * distance)
/** Altura na tela, de 0 em cima a 1 embaixo. */
export const heightAt = (distance: number) => 0.737 - 1.78 * ((1 + DEPTH * distance) ** CURVE - 1)
/** Metade da largura da pista, em partes da largura da tela. */
export const halfAt = (distance: number) => 0.329 * scaleAt(distance)
/** As páginas entram e saem aos poucos. */
export const fadeAt = (distance: number) => Math.max(0, Math.min(1, distance > 0 ? (FAR - distance) / 1.1 : (distance - NEAR) / 0.35))

/** Três faixas, para uma página não esconder a seguinte. */
const LANES = [0, 0.65, -0.65]
export const laneOf = (index: number) => LANES[index % LANES.length]

const TICKS = 10

/** Os desenhos da pista, para uma posição e um tamanho de tela. */
export function roadAt(position: number, width: number, height: number) {
  const point = (distance: number, side: number, out = 0) =>
    `${(width * (0.5 + side * halfAt(distance) + Math.sign(side) * out * scaleAt(distance))).toFixed(1)} ${(height * heightAt(distance)).toFixed(1)}`
  const steps = Array.from({ length: 41 }, (_, i) => NEAR + ((FAR - NEAR) * i) / 40)
  const curve = (side: number) => steps.map((distance) => point(distance, side)).join('L')
  let ticks = ''
  let rungs = ''
  for (let i = Math.ceil((position + NEAR) * TICKS); i <= (position + FAR) * TICKS; i++) {
    const distance = i / TICKS - position
    const main = i % TICKS === 0
    for (const side of [-1, 1]) ticks += `M${point(distance, side)}L${point(distance, side, main ? 0.045 : 0.022)}`
    if (main) rungs += `M${point(distance, -1)}L${point(distance, 1)}`
  }
  const far = [...steps].reverse()
  return {
    floor: `M${curve(-1)}L${far.map((distance) => point(distance, 1)).join('L')}Z`,
    edges: `M${curve(-1)}M${curve(1)}`,
    lanes: `M${curve(-1 / 3)}M${curve(1 / 3)}`,
    ticks,
    rungs
  }
}
