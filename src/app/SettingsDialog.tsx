import { type ReactNode, useEffect, useId, useState } from 'react'
import { platform, type Theme } from '../platform'
import { DEFAULTS, FONTS, SPELLING, type VaultSettings, WIDTHS } from '../vault/vault-settings'
import { Dialog } from './dialogs'
import { messageOf } from './use-workspace'
import { vaultName } from './VaultList'

const THEMES: Record<Theme, string> = { system: 'Igual ao Windows', light: 'Claro', dark: 'Escuro' }
const order = new Intl.Collator('pt-BR', { numeric: true })

function Setting({ label, hint, children }: { label: string; hint?: string; children(id: string): ReactNode }) {
  const id = useId()
  return (
    <div className="setting">
      <div>
        <label htmlFor={id}>{label}</label>
        {hint && <small>{hint}</small>}
      </div>
      {children(id)}
    </div>
  )
}

function Choice<T extends string>({ id, value, options, onChange }: { id: string; value: T; options: Record<T, string>; onChange(value: T): void }) {
  return (
    <select id={id} value={value} onChange={(event) => onChange(event.target.value as T)}>
      {(Object.keys(options) as T[]).map((key) => (
        <option key={key} value={key}>
          {options[key]}
        </option>
      ))}
    </select>
  )
}

const labels = <T extends string>(options: Record<T, { label: string }>) =>
  Object.fromEntries(Object.entries<{ label: string }>(options).map(([key, { label }]) => [key, label])) as Record<T, string>

interface Props {
  vault: string
  folders: string[]
  settings: VaultSettings
  onSettings(settings: VaultSettings): void
  onVaults(): void
  onClose(): void
}

export function SettingsDialog({ vault, folders, settings, onSettings, onVaults, onClose }: Props) {
  const [theme, setTheme] = useState<Theme | null>(null)
  const [version, setVersion] = useState('')
  const [licenses, setLicenses] = useState<string | null>(null)
  const [error, setError] = useState('')
  const attempt = (task: Promise<void>) => {
    setError('')
    task.catch((e) => setError(messageOf(e)))
  }
  useEffect(() => {
    attempt(platform.theme().then(setTheme))
    attempt(platform.version().then(setVersion))
    // O arquivo pode ter mudado fora do app.
    attempt(platform.vaultSettings().then(onSettings))
  }, [onSettings])
  const change = (changes: Partial<VaultSettings>) => attempt(platform.saveVaultSettings(changes).then(onSettings))

  // A pasta escolhida aparece mesmo se ainda não existir: ela é criada no primeiro uso.
  const folderOptions = (...extra: (string | null)[]) =>
    [...new Set([...folders, ...extra])].filter((folder): folder is string => !!folder).sort(order.compare).map((folder) => (
      <option key={folder} value={`/${folder}`}>
        {folder}
      </option>
    ))

  if (licenses !== null) {
    return (
      <Dialog title="Licenças" onClose={onClose}>
        <button className="back" onClick={() => setLicenses(null)}>
          Voltar
        </button>
        <pre className="licenses" tabIndex={0}>
          {licenses}
        </pre>
      </Dialog>
    )
  }
  return (
    <Dialog title="Configurações" onClose={onClose}>
      {error && <p role="alert">{error}</p>}
      <div className="settings">
        <h3>Neste computador</h3>
        <Setting label="Tema">{(id) => theme && <Choice id={id} value={theme} options={THEMES} onChange={(next) => attempt(platform.setTheme(next).then(setTheme))} />}</Setting>

        <h3>No cofre {vaultName(vault)}</h3>
        <Setting label="Fonte das notas">{(id) => <Choice id={id} value={settings.font} options={labels(FONTS)} onChange={(font) => change({ font })} />}</Setting>
        <Setting label="Largura do texto">
          {(id) => <Choice id={id} value={settings.lineWidth} options={labels(WIDTHS)} onChange={(lineWidth) => change({ lineWidth })} />}
        </Setting>
        <Setting label="Pasta de anexos" hint="Vale para os próximos anexos. Os que já existem ficam onde estão.">
          {(id) => (
            <select id={id} value={`/${settings.attachmentsFolder}`} onChange={(event) => change({ attachmentsFolder: event.target.value.slice(1) })}>
              <option value="/">Raiz do cofre</option>
              {folderOptions(settings.attachmentsFolder, DEFAULTS.attachmentsFolder)}
            </select>
          )}
        </Setting>
        <Setting label="Criar notas novas">
          {(id) => (
            <select
              id={id}
              value={settings.newNotesFolder === null ? 'here' : `/${settings.newNotesFolder}`}
              onChange={(event) => change({ newNotesFolder: event.target.value === 'here' ? null : event.target.value.slice(1) })}
            >
              <option value="here">Na pasta em uso</option>
              <option value="/">Raiz do cofre</option>
              {folderOptions(settings.newNotesFolder)}
            </select>
          )}
        </Setting>
        <Setting label="Atualizar links" hint="Ao renomear ou mover, corrige os links nas outras notas.">
          {(id) => <input id={id} type="checkbox" checked={settings.updateLinks} onChange={(event) => change({ updateLinks: event.target.checked })} />}
        </Setting>
        <Setting label="Verificar a ortografia" hint="O dicionário pode ser baixado da internet. Com os dois idiomas, as sugestões vêm só em inglês.">
          {(id) => <Choice id={id} value={settings.spelling} options={labels(SPELLING)} onChange={(spelling) => change({ spelling })} />}
        </Setting>
        <div className="setting">
          <small className="path">{vault}</small>
          <button onClick={() => attempt(platform.showVault())}>Abrir a pasta</button>
          <button onClick={onVaults}>Trocar de cofre</button>
        </div>

        <h3>Sobre</h3>
        <div className="setting">
          <span>mynotion {version}</span>
          <button onClick={() => attempt(platform.licenses().then(setLicenses))}>Licenças</button>
        </div>
      </div>
    </Dialog>
  )
}
