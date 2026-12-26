/** Os textos que o app mostra sozinho: dicas, avisos e erros. */
import type { ComponentProps, ReactNode } from 'react'

/** Uma dica, ou o que aparece no lugar de uma lista vazia. */
export const Hint = (props: ComponentProps<'p'>) => <p className="hint" {...props} />

/** Um erro perto do que o causou. */
export const Problem = ({ children }: { children: ReactNode }) => (
  <p className="problem" role="alert">
    {children}
  </p>
)

/** O meio de uma aba sem nada para mostrar. */
export const Empty = ({ children }: { children: ReactNode }) => <div className="empty">{children}</div>

/** Um aviso no alto da página, com o que dá para fazer. */
export const Notice = ({ text, children }: { text: string; children: ReactNode }) => (
  <div className="notice" role="alert">
    <span>{text}</span>
    {children}
  </div>
)

/** Um aviso que some sozinho. */
export const Toast = ({ text, children }: { text: string; children: ReactNode }) => (
  <div className="toast surface" role="status">
    <span>{text}</span>
    {children}
  </div>
)
