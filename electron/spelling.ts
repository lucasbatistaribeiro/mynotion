/** Verificação ortográfica e o menu do botão direito nos textos. */
import { type BrowserWindow, Menu, type MenuItemConstructorOptions, session } from 'electron'
import { SPELLING, type VaultSettings } from '../src/vault/vault-settings'

/** Desligada, o Electron não baixa nenhum dicionário. */
export function setSpelling(spelling: VaultSettings['spelling']) {
  const { defaultSession } = session
  const { languages } = SPELLING[spelling]
  if (languages.length) defaultSession.setSpellCheckerLanguages(languages)
  defaultSession.setSpellCheckerEnabled(languages.length > 0)
}

/** Não aparece onde a interface tem o próprio menu. */
export function textMenu(win: BrowserWindow) {
  win.webContents.on('context-menu', (_, params) => {
    const { misspelledWord: word, dictionarySuggestions, editFlags, isEditable, selectionText } = params
    const items: MenuItemConstructorOptions[] = []
    if (isEditable && word) {
      for (const suggestion of dictionarySuggestions) items.push({ label: suggestion, click: () => win.webContents.replaceMisspelling(suggestion) })
      if (!dictionarySuggestions.length) items.push({ label: 'Nenhuma sugestão', enabled: false })
      items.push(
        { label: 'Adicionar ao dicionário', click: () => void session.defaultSession.addWordToSpellCheckerDictionary(word) },
        { type: 'separator' }
      )
    }
    if (isEditable) items.push({ role: 'cut', label: 'Recortar', enabled: editFlags.canCut })
    if (isEditable || selectionText.trim()) items.push({ role: 'copy', label: 'Copiar', enabled: editFlags.canCopy })
    if (isEditable) items.push({ role: 'paste', label: 'Colar', enabled: editFlags.canPaste })
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win })
  })
}
