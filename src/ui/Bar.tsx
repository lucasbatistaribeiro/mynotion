import type { ReactNode } from 'react'

/** Uma barra de botões que flutua sobre o conteúdo. */
export const Bar = ({ label, vertical, className = '', children }: { label: string; vertical?: boolean; className?: string; children: ReactNode }) => (
  <div className={`bar surface ${vertical ? 'vertical ' : ''}${className}`} role="toolbar" aria-label={label} aria-orientation={vertical ? 'vertical' : undefined}>
    {children}
  </div>
)
