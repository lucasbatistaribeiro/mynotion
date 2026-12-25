import { useEffect, useState } from 'react'
import { platform, type RecentVault } from '../platform'

export const vaultName = (path: string) => path.replace(/[\\/]+$/, '').replace(/^.*[\\/]/, '') || path

interface Props {
  current?: string
  onOpen(path: string): void
  /** Escolhe uma pasta. Com um caminho, ela entra no lugar do cofre que sumiu. */
  onPick(instead?: string): void
}

export function VaultList({ current, onOpen, onPick }: Props) {
  const [vaults, setVaults] = useState<RecentVault[]>([])
  useEffect(() => void platform.listVaults().then(setVaults, () => {}), [current])
  return (
    <div className="vaults">
      {vaults.map(({ path, available }) => (
        <div key={path} className="vault-item">
          <button className="vault-open" disabled={!available} aria-current={path === current || undefined} title={path} onClick={() => onOpen(path)}>
            <span className="ellipsis">{vaultName(path)}</span>
            <small className="ellipsis">{available ? path : `Pasta não encontrada: ${path}`}</small>
          </button>
          {!available && <button onClick={() => onPick(path)}>Localizar</button>}
          {path !== current && (
            <button title="A pasta e as notas não são apagadas" onClick={() => void platform.forgetVault(path).then(setVaults)}>
              Tirar da lista
            </button>
          )}
        </div>
      ))}
      <button className="primary" onClick={() => onPick()}>
        Abrir pasta
      </button>
    </div>
  )
}
