import { useEffect, useState } from 'react'
import { platform, type Theme, type UpdateState } from '../platform'
import { DEFAULTS, FONTS, SPELLING, type VaultSettings, WIDTHS } from '../vault/vault-settings'
import { Dialog } from '../ui/Dialog'
import { Problem } from '../ui/messages'
import { CheckSetting, ChoiceSetting, Setting } from '../ui/Setting'
import { messageOf } from './use-workspace'
import { vaultName } from './VaultList'

const THEMES: Record<Theme, string> = { system: 'Igual ao Windows', light: 'Claro', dark: 'Escuro' }
const RELEASES = 'https://github.com/lucasbatistaribeiro/mynotion/releases'

function updateText(update: UpdateState) {
  switch (update.step) {
    case 'off':
      return 'Só o app instalado se atualiza.'
    case 'checking':
      return 'Procurando…'
    case 'current':
      return 'Esta é a versão mais nova.'
    case 'downloading':
      return `Baixando a versão ${update.version}: ${update.percent}%`
    case 'ready':
      return `A versão ${update.version} está pronta. Ela entra quando o app fechar.`
    case 'error':
      return `Não deu para atualizar. ${update.message}`
    default:
      return ''
  }
}

const order = new Intl.Collator('pt-BR', { numeric: true })

const labels = <T extends string>(options: Record<T, { label: string }>) =>
  Object.fromEntries(Object.entries<{ label: string }>(options).map(([key, { label }]) => [key, label])) as Record<T, string>

interface Props {
  vault: string
  folders: string[]
  settings: VaultSettings
  update: UpdateState
  onInstall(): void
  onSettings(settings: VaultSettings): void
  onVaults(): void
  onClose(): void
}

export function SettingsDialog({ vault, folders, settings, update, onInstall, onSettings, onVaults, onClose }: Props) {
  const [theme, setTheme] = useState<Theme | null>(null)
  const [version, setVersion] = useState('')
  const [autoUpdate, setAutoUpdate] = useState<boolean | null>(null)
  const [licenses, setLicenses] = useState<string | null>(null)
  const [error, setError] = useState('')
  const attempt = (task: Promise<void>) => {
    setError('')
    task.catch((e) => setError(messageOf(e)))
  }
  useEffect(() => {
    attempt(platform.theme().then(setTheme))
    attempt(platform.version().then(setVersion))
    attempt(platform.autoUpdate().then(setAutoUpdate))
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
      {error && <Problem>{error}</Problem>}
      <div className="settings">
        <h3>Neste computador</h3>
        {theme && <ChoiceSetting label="Tema" value={theme} options={THEMES} onChange={(next) => attempt(platform.setTheme(next).then(setTheme))} />}
        {autoUpdate !== null && (
          <CheckSetting
            label="Atualizar o app sozinho"
            hint="Procura versões novas no GitHub e instala quando o app fecha."
            checked={autoUpdate}
            onChange={(next) => attempt(platform.setAutoUpdate(next).then(setAutoUpdate))}
          />
        )}

        <h3>No cofre {vaultName(vault)}</h3>
        <ChoiceSetting label="Fonte das notas" value={settings.font} options={labels(FONTS)} onChange={(font) => change({ font })} />
        <ChoiceSetting label="Largura do texto" value={settings.lineWidth} options={labels(WIDTHS)} onChange={(lineWidth) => change({ lineWidth })} />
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
        <CheckSetting
          label="Atualizar links"
          hint="Ao renomear ou mover, corrige os links nas outras notas."
          checked={settings.updateLinks}
          onChange={(updateLinks) => change({ updateLinks })}
        />
        <ChoiceSetting
          label="Verificar a ortografia"
          hint="O dicionário pode ser baixado da internet. Com os dois idiomas, as sugestões vêm só em inglês."
          value={settings.spelling}
          options={labels(SPELLING)}
          onChange={(spelling) => change({ spelling })}
        />
        <div className="setting">
          <small className="path">{vault}</small>
          <button onClick={() => attempt(platform.showVault())}>Abrir a pasta</button>
          <button onClick={onVaults}>Trocar de cofre</button>
        </div>

        <h3>Sobre</h3>
        <div className="setting">
          <div>
            mynotion {version}
            <small role="status">{updateText(update)}</small>
          </div>
          {update.step === 'ready' ? (
            <button onClick={onInstall}>Reiniciar e atualizar</button>
          ) : (
            <button disabled={!['idle', 'current', 'error'].includes(update.step)} onClick={() => attempt(platform.checkUpdates())}>
              Procurar atualização
            </button>
          )}
          <button onClick={() => window.open(RELEASES)}>Novidades</button>
          <button onClick={() => attempt(platform.licenses().then(setLicenses))}>Licenças</button>
        </div>
      </div>
    </Dialog>
  )
}
