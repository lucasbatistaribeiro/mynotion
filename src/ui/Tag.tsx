import type { ReactNode } from 'react'

/** Fundos claros no tema claro e apagados no escuro, para o texto ficar sempre legível. */
const COLORS = [
  ['#e3e2e0', '#4a4a4a'],
  ['#eee0da', '#5a4034'],
  ['#fadec9', '#6b4526'],
  ['#fdecc8', '#665029'],
  ['#dbeddb', '#355343'],
  ['#d3e5ef', '#2f4c68'],
  ['#e8deee', '#513c66'],
  ['#f5e0e9', '#633a4e'],
  ['#ffe2dd', '#693c37']
]

/** O mesmo texto tem sempre a mesma cor, em qualquer página. */
function colorFor(text: string) {
  let sum = 0
  for (const char of text.toLowerCase()) sum = (sum * 31 + char.codePointAt(0)!) >>> 0
  const [light, dark] = COLORS[sum % COLORS.length]
  return `light-dark(${light}, ${dark})`
}

/** Uma etiqueta: um valor de uma lista ou uma tag, na página e nos cartões. */
export const Tag = ({ text, children }: { text: string; children?: ReactNode }) => (
  <span className="chip" style={{ background: colorFor(text) }}>
    {text}
    {children}
  </span>
)
